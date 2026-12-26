# Online booking and Square checkout

[Booking preview](https://app.gttruckparking.com/book/preview) · [Decision](decisions.md#d-078--online-reservations) · [Release review](production.md#release-review)

**[Online booking](https://book.gttruckparking.com/book) opened to customers on December 23, 2026.** See the [launch result](online-launch.md#step-4-result). Never use it for tests, because every booking is real.

The preview uses a fictional driver, simulated availability and simulated payment. It never submits customer details. While checkout is disabled or in Sandbox, `/book` sends customers back to the [current request form](https://gttruckparking.com/#reserve). Interactive booking requests return 503 when disabled and 403 without employee access in Sandbox.

## Customer booking host

**Open to customers since December 23.** See the [step 4 result](online-launch.md#step-4-result). The [hostname checks](production.md#december-23-closed-customer-hostname) passed. The [nginx template](../deploy/book.conf.template) defaults to closed. The installed file is open.

1. Keep the dedicated loopback destination separate from the staff and private Sandbox processes. The live booking service runs on loopback port 3201 and the payment receiver on 3202. To stop new bookings, use the [pause file](online-launch.md#step-1-result) instead of booking_open, so paying customers can still see their result. The proxy overwrites incoming client IP headers. Recheck the trusted address chain if another proxy is introduced.
2. Preserve the HTTP certificate challenge route, fixed HTTPS redirect and automatic renewal. Test nginx syntax and check both existing sites before and after approved changes. Keep the deployed private configuration separate from the generic template.
3. While closed, check that / and /book redirect to the existing request form. The booking API, staff routes, Sandbox and preview must be inaccessible except for the [Square setup checks](#square-production-preparation). The Apple Pay association file is served directly. Run [the offline host checks](../tests/booking-host.sh) with Docker on Linux. They use plain HTTP and a dummy upstream so they complement the public checks. The production app still needs separate verification.
4. At an approved opening, use GT_BOOKING_ORIGIN=https://book.gttruckparking.com with /book for customers and /book/api?webhook for Square. Verify return URLs, signed delivery, cleanup and the correct merchant before accepting traffic. Only the customer site may receive this configuration. Keep the staff app private and the current request form available. Do not use the closed template to pause a running checkout with outstanding payments because it blocks notifications too.

## Unpaid hold limits

The proposed defaults are two simultaneous unpaid holds per IPv4 address or IPv6 /64 and ten across the lot, including different dates. Shared networks can group unrelated drivers. Monitor refusals before tightening these limits. The previous phone and plate checks still apply. Matching retries keep the same expiration. A full bucket returns HTTP 429 before a Square link is requested. Checking status and cancelling remain available.

The [migration](../supabase/migrations/20261223070918_limit_unpaid_online_holds.sql) counts unexpired pending rows under the existing lot lock. Confirmation, release or expiry frees capacity. The server derives a keyed network tag from the trusted proxy address using the same private cleanup secret on all instances. The database receives the tag without the address. Cleanup clears stale tags. The limit is shared across processes and survives restarts.

The [Booking Test database checks](production.md#december-23-sandbox-hold-verification) passed. The [shared release](production.md#december-23-network-limit-release) is active with network tags in Sandbox. The [employee database migration](production.md#december-23-employee-hold-limits) is also complete. Keep the private Sandbox checkout on Booking Test. Older clients share one fallback bucket while switching. A missing or invalid proxy address blocks new checkout. The [fictional tests](../tests/online-booking.mjs) cover both caps, changing details, equivalent addresses, retries and recovery. Never exercise these limits on employee records.

## Private Sandbox checkout

Employees can open [the private checkout](https://app.gttruckparking.com/book/sandbox) and use their staging employee login. Complete the usual second factor if prompted. Verify the **Square Sandbox** banner before testing. Use fictional driver details and Square test cards only. Stay in the same tab for the return from Square. Choose **Sign out** when done. Do not share a payment link.

In `sandbox` mode the app checks the employee project configured by `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Keep these settings consistent at build and runtime. The server checks the active employee session for each availability, checkout, status and cancellation request. An old open form, a locked session or a login without employee access cannot use the API. The isolated booking project and Square never receive the staff sign-in token. Missing employee configuration closes staff checkout. The signed webhook and scheduled cleanup continue independently.

Sandbox payments return to `/book/sandbox?return=1`. The former public return URL redirects to the request form. Changing a route does not cancel a previously issued Square link. Check [outstanding links](#closing-checks) and keep notifications and cleanup running until those orders settle or expire. The [iPhone wallet test](#iphone-wallet-test) is a separate invitation-only workflow and its page is closed in normal Sandbox mode.

With Edge installed, run [node tests/private-booking.mjs](../tests/private-booking.mjs) during Sandbox testing. It checks both public redirects, the sign-in page, denied guest operations and rejected unsigned requests. **Never run the signed-in check against the [live staff app](decisions.md#d-097--hosted-staff-app-is-live), because it needs a test account.** On a separate test project, supply its URL and a disposable staff account using `NEXT_PUBLIC_SUPABASE_URL`, `QA_STAFF_EMAIL` and `QA_STAFF_PASSWORD` in the test process only. It checks phone and desktop availability and verifies sign-out invalidates the session. It creates no hold and sends no payment. Remove the test identity afterward.

## Square Production preparation

The [closed proxy](production.md#december-23-square-setup-checks) serves the [association file](https://book.gttruckparking.com/.well-known/apple-developer-merchantid-domain-association) and answers connectivity probes. This does not enable checkout or process payments.

1. Select the correct application and **Production** in the [Square Developer Console](https://developer.squareup.com/console/en/apps). Confirm the intended merchant and location. Keep all Sandbox subscriptions as they are.
2. Square Production shows book.gttruckparking.com as Verified under **Apple Pay Web**. The owner paid the [first real booking](online-launch.md#step-3-result) with Apple Pay. Google Pay is untested.
3. The [existing Production subscription](production.md#december-23-disabled-production-webhook) uses API version 2026-12-16 for payment.created and payment.updated at exactly `https://book.gttruckparking.com/book/api?webhook`. It was [enabled on December 23](online-launch.md#step-2-result). Do not duplicate it.
4. The installed receiver handles delivery. It must [validate signatures](https://developer.squareup.com/docs/webhooks/step3validate) using the production subscription key, the exact URL and original body. Keep credentials out of Git, chat and the Sandbox runtime. Never acknowledge an unprocessed payment. Confirm a genuine notice and unrelated-sale handling before opening checkout.

The [receiver](../tools/production-receiver.mjs) is started by [payment-receiver.mjs](../tools/payment-receiver.mjs). It is [installed](receiver-installation.md#stage-3-result) on the server, and the proxy now [passes it Square's notices](online-launch.md#step-2-result). Run `node tests/production-receiver.mjs` and `npm run test:book` locally.

The [offline reconciler](../tools/payment-reconciliation.mjs) reads current payment details through a simulated lookup. The [integration test](../tests/payment-reconciliation.mjs) uses signed loopback requests and a disposable copy of fictional Postgres data. It commits event IDs, payment-to-order bindings and ledger changes together before acknowledging delivery. The existing booking function locks the order and checks USD price and eligibility. Extra payments and refunds go to staff review. No automatic refund is issued. A failed transaction returns 503 for retry. An unknown tagged checkout retries while unrelated sales stay outside the booking ledger.

The [concurrency test](../tests/postgres-payments.mjs) passed twice on PostgreSQL 17.12. Run `node tests/postgres-payments.mjs` on Windows with the existing local pg-rehearsal tools (pg and @embedded-postgres/windows-x64). It creates a temporary password-protected cluster on loopback, loads only demo records and migrations, and removes the cluster after shutdown. Two writers use independent transactions. An observer checks pg_blocking_pids before releasing the first writer. Seven races cover duplicate events, different events for one payment, extra payments, rollback and retry, conflicting payment and event IDs, and repeated refunds. Each run confirmed six fictional advances totaling $2,520 with one extra-payment review and one refund review.

The [access script](../deploy/receiver/install.sql) is [installed in the staff database](receiver-installation.md#stage-2-result). The tests use disposable databases only. Both PostgreSQL writers sign in as gt_payment_receiver with a temporary password. The administrator prepares fictional data and observes results. Each writer passed 20 denial checks. The test also checks effective table permissions and privileged functions in the application schemas. Only gt_receiver.record_payment is available as a privileged application function. A separate non-login owner calls the ledger with fixed payment and refund operations. The receiver cannot directly read guest details, edit receipts, change event history or run general booking operations.

The receiver is trusted to supply verified payment facts. Database permissions alone cannot prove Square received funds. The [server lookup](../tools/square-lookup.mjs) has no default network transport or credentials. After signature verification it checks [location ownership](https://developer.squareup.com/reference/square/locations-api/retrieve-location), active status and USD before fetching [current payment details](https://developer.squareup.com/reference/square/payments-api/get-payment). The two GET requests share a five-second timeout. Redirects are blocked. Lookup failures return 503 before ledger writes. Tests use simulated responses only.

Read-only catalog checks found matching booking permissions on both hosted projects. Anonymous and authenticated roles cannot execute either booking function or directly access the two booking tables. The service role can execute the functions and bypass row security. Keep the receiver separate. Default grants exist in the public schema, so use a dedicated private schema and recheck effective permissions after any approved installation. The restricted receiver was [installed later](receiver-installation.md#stage-3-result).

Square Dashboard and the Production developer console agreed on the merchant and one main location. Keep business identifiers private. A read-only Production RetrieveLocation request returned HTTP 200, matched the Dashboard location ID and business details, and supplied the associated merchant ID, ACTIVE status and USD currency. Recheck the pair when provisioning. No credentials or IDs are stored here.

The [credential template](../deploy/receiver-credentials.conf.example) and [loader](../tools/receiver-credentials.mjs) are used by the installed service. The host has systemd 255 and systemd-creds. The closed receiver service is [installed](receiver-installation.md#stage-3-result). The Square credentials are [stored encrypted](production.md#december-23-square-credential-check) and only that service uses them. A temporary Linux test encrypted and decrypted all five fictional values with a disposable host key in memory. Wrong labels and truncated files failed. A separate non-root transient service received fictional values on a read-only mount. The loader test substituted the temporary unit path. On this systemd 255 host the directory is root-owned 0550 and files are root-owned 0440. The loader uses /usr/bin/python3 to verify the access list grants the service user read access and grants no group or other access. An ordinary file failed the check. In a subsequent approved storage check, [LoadCredentialEncrypted](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec) delivered all five encrypted fictional values to the loader under a temporary unit. The temporary files were removed. Review private operator notes before provisioning provider credentials. Verify the dedicated unit separately before activation. The receiver must fail closed on missing files, wrong ownership or unsupported permissions. Never share the staff or Sandbox service account.

For an approved installation, encrypt each value separately with systemd-creds using the exact template credential name and protected standard input. Keep encrypted files in a root-only directory outside releases, Git and backups accessible to the application. Never supply secrets through chat, command arguments, environment files or logs. Use a dedicated restricted database password, a read-only Square token where available and the Production subscription signing key. Verify credential recovery and replacement before activation. Keep the webhook disabled throughout setup. The offline tests use fictional values and a temporary Postgres password. They do not validate installed Production credentials. Confirm missing-event monitoring, refund handling, retention and recovery with the actual integration. Keep delivery disabled until separately approved.

## Register the notification URL

In the Square Developer Console, select **Sandbox → Webhooks → Subscriptions → Add subscription**. For GT Parking staging, use `https://app.gttruckparking.com/book/api?webhook` and select `payment.created` and `payment.updated`. Keep the query string unchanged. For another deployment, use its own origin. [Save the subscription](https://developer.squareup.com/docs/webhooks/step2subscribe) to obtain the signature key. Store that key privately on the server for this subscription.

GET and HEAD verify connectivity. Before checkout is configured, an empty unsigned POST or an unsigned `{}` also checks connectivity. No setup check creates a reservation, stores data or contacts Square. Payment notifications return an error until the server can verify them and record payments. Use Sandbox verification for a delivery test before setting up a separate booking database. Keep live payments disabled during testing.

## Verify the Sandbox connection

To verify delivery only, use `GT_BOOKING_MODE=sandbox-verify`, `GT_BOOKING_ORIGIN` and the subscription's Sandbox `GT_SQUARE_WEBHOOK_KEY` on the server. Keep the access token separate from the web process in this mode. Only use the test subscription. A [Square test event](https://developer.squareup.com/reference/square/webhook-subscriptions-api/test-webhook-subscription) for each of `payment.created` and `payment.updated` should return HTTP 200. A wrong signature must fail. The handler reports verified delivery without logging the payload, creating a hold, posting money or connecting to the employee database. The public booking URL continues to send visitors to the existing request form. Switch to the isolated checkout environment below to test a paid stay end to end.

## Apple Pay

The server requests Apple Pay on each new [Square checkout link](https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations) alongside card payment. Both use the same amount and verified payment flow. Square handles the wallet on its own page. The preview simulates payment. Sandbox links omit email autofill because placeholder addresses can fail Square's validation.

Before launch, review [Square payment link settings](https://squareup.com/help/us/en/article/8364-customize-square-payment-links) and verify presentation in Safari with an eligible Apple device. Square's [Checkout Settings API](https://developer.squareup.com/docs/checkout-api/checkout-settings) does not support Sandbox. An enabled link flag alone does not demonstrate a wallet transaction.

## iPhone wallet test

The Apple Pay verification file is managed separately from Git. Install it in each candidate and compare the served bytes with the original before switching. Run the [public domain and private access check](../tests/private-booking.mjs) afterward. A reachable file alone cannot establish wallet availability or successful payment.

Square's [hosted Sandbox checkout](https://developer.squareup.com/docs/checkout-api/guidelines-and-limitations) does not process Apple Pay payments. For an actual wallet prompt use a temporary invitation to `/book/test` in Safari on an eligible iPhone. Keep the entire link including its fragment. Choose dates, use the prefilled fictional details and continue to the payment step. Apple Pay uses a valid card already in Wallet. Square's [Web Payments SDK Sandbox](https://developer.squareup.com/docs/web-payments/apple-pay) does not charge the card. The separate **Use Square’s test card** option exercises the rest of the flow without Apple Pay. Success produces a `TEST-` confirmation. No real space is reserved.

The web domain must show **Verified** under **Apple Pay → Web** in the Sandbox Developer Console. Keep Square's original verification file at `/.well-known/apple-developer-merchantid-domain-association` across releases. Serve it unchanged with an HTTPS 200 and no redirect. The [native iOS settings](https://developer.squareup.com/docs/in-app-payments-sdk/add-digital-wallets/apple-pay) are for an app built with the In-App Payments SDK.

This trial requires `sandbox-verify`, an independently started [test worker](../tools/square-wallet-sandbox.mjs), and a private invitation. The worker uses the application's migrations in a disposable in-memory Postgres database, a local Unix socket and only Square's Sandbox API. Start a single worker from the application root with Node 22.18 or newer. Keep the Sandbox configuration and temporary invite in owner-only files outside Git. Choose a random 32-character lowercase hexadecimal invitation and an expiry of at most eight days. Stock the test with fictional data only. The worker limits attempts and expires automatically. Stopping it clears the test ledger. Do not add test secrets or private links to Git or logs.

Run `node tests/wallet-trial.mjs` with `GT_BOOKING_MODE=sandbox-verify` on the fictional QA server to check phone layouts and mocked authorization. Verify a physical device separately.

## Prices and stay dates

The [online rates](../app/book/options.ts) are USD amounts in cents before sales tax. They remain in effect until changed. The database computes the total again from the server's rates with tax before holding a space. Existing holds retain their quoted amount.

| Plan | Price | Period |
| --- | ---: | --- |
| Daily | $50 ([temporary](decisions.md#d-115--online-daily-rate), normally $30) | Eastern departure date minus arrival date, minimum one day, up to 31 days |
| Monthly | $750 | Through the day before the next monthly anniversary, with manual renewal |

Florida sales tax is added on top ([D-118](decisions.md#d-118--online-prices-before-sales-tax), not live yet). The total changes by payment date in Eastern time:

| Paid | Tax rate | Daily | Monthly |
| --- | ---: | ---: | ---: |
| Through December 31, 2026 | 7% | $53.50 | $802.50 |
| From January 1, 2027 | 7.25% | $53.63 | $804.38 |

The summary lists the tax on its own line, and the Square item name states it. Tax is rounded to the cent for each day, then multiplied. Keep Square's own sales tax off for payment links. If Square adds tax, the amount no longer matches and the payment goes to staff review instead of confirming. Check the [county rate table](https://floridarevenue.com/taxes/taxesfees/Pages/discretionary.aspx) each November and update [the rate](../app/book/options.ts).

Checkout shows the [change and refund terms](decisions.md#d-096--online-change-and-refund-terms) and requires agreement before payment. Staff decide each refund.

A single checkout pays the entire stay. There is no manual 5% fee, split payment or recurring charge. Online customers do not sign in to the employee application or choose a numbered space.

## Isolated sandbox

The [employee project ledger account](production.md#december-23-ledger-account) is separate from the Booking Test identity. Keep the private Sandbox on its own actor and database.

Set up on 2026-12-22: staging runs checkout in `sandbox` mode against a separate Supabase test project. See the [staging record](production.md#current-staging-host).

1. Use a separate Supabase test project with fictional data. Apply the project migrations in order, including the [online checkout migration](../supabase/migrations/20261222001007_online_reservation_checkout.sql). Keep public signups disabled. Use a dedicated test Auth user with a matching disabled employee named `Online reservations`. This identity attributes transactions in reports. Keep it disabled. Do not reuse an employee's account.
2. Use a dedicated HTTPS test deployment. Point the checkout server at the isolated project with a different URL from the employee app configured on that deployment. Inspect resulting records in the isolated project or in a separate test employee app pointed at that same test project. Configure server-only environment variables at runtime. Keep credentials out of Git, client environment variables, logs and chat. Restart after setting or rotating them.
3. Configure a Square Sandbox [webhook](https://developer.squareup.com/docs/webhooks/step3validate) for `payment.created` and `payment.updated`. Use the exact notification URL formed by appending `/book/api?webhook` to the HTTPS origin. Preserve the raw request body and query string through the proxy.
4. Have one private scheduler POST to `/book/api?cleanup` every minute with its own Bearer credential. [Staging](production.md#current-staging-host) uses a service timer. Leave the previous cron entry disabled. Monitor failures and nonzero remaining counts. Holds stop blocking inventory at expiry even if the scheduler fails. The job attempts to delete unused Square links, then clears abandoned guest details after one day. A late payment goes to staff review.
5. Keep the proxy's client IP header authoritative. Limit request sizes and checkout traffic at the edge, including across app replicas. The application adds a per-process throttle and rejects duplicate pending checkouts by phone or plate.

These variables apply to Sandbox. [Live checkout](online-launch.md#step-1-result) reads its Square token, location, database password and cleanup secret from the [service's encrypted files](../deploy/booking/gt-booking.service) and ignores the variables for them.

| Server variable | Value |
| --- | --- |
| `GT_BOOKING_MODE` | Leave unset to disable checkout. Use `sandbox-verify` for signed delivery checks, `sandbox` for isolated checkout. Only the [booking service](../deploy/booking/gt-booking.service) sets `production`. |
| `GT_BOOKING_ORIGIN` | Exact HTTPS origin of this deployment, without a trailing slash |
| `GT_BOOKING_SUPABASE_URL` | Isolated project URL |
| `GT_BOOKING_SUPABASE_KEY` | Server secret key for that project |
| `GT_BOOKING_ACTOR_ID` | Dedicated disabled employee UUID in that project |
| `GT_SQUARE_ACCESS_TOKEN` | Square API token for the selected environment with payment read and checkout order permissions |
| `GT_SQUARE_LOCATION_ID` | Matching Square location |
| `GT_SQUARE_WEBHOOK_KEY` | Signature key for this exact notification subscription |
| `GT_BOOKING_CRON_SECRET` | Random secret of at least 24 characters for the scheduler |
| `GT_POSTMARK_TOKEN` | Postmark server token for [confirmation emails](#confirmation-emails). Use `POSTMARK_API_TEST` in Sandbox. Optional in every mode ([D-084](decisions.md#d-084--checkout-without-email-settings)). On hold with [emails](#confirmation-emails). |
| `GT_MAIL_FROM` | `GT Truck Parking <reservations@gttruckparking.com>` |

## Confirmation emails

**On hold since 2026-12-22.** The deployed app contains the optional mail code. The isolated Sandbox has no confirmation queue or configured Postmark delivery. Keep both disabled until the owner resumes email. This is independent of payment launch approval under [D-084](decisions.md#d-084--checkout-without-email-settings).

Each verified booking gets one confirmation email through [Postmark](https://postmarkapp.com/developer/user-guide/send-email-with-api) ([D-082](decisions.md#d-082--booking-confirmation-emails)). The [email migration](../supabase/migrations/20261222200000_booking_confirmation_emails.sql) queues the message in the same transaction that posts the stay. The every-minute cleanup run sends it, so a slow email service never affects a payment notification. Payments that go to staff review get no email.

The email shows the confirmation number, plan, dates, plate, amount paid and office phone. Replies go to the office email. Sent emails appear in team activity. Failed sends are retried for up to a day. An address Postmark rejects, or a message still unsent after six attempts or a day, leaves a shift note asking staff to call the driver with the confirmation number.

After separate approval to enable confirmation emails, complete these steps before relying on delivery.
1. Create a Postmark server and add the business domain as a sender. Add its DKIM and Return-Path records and a DMARC record at the DNS provider. Ask Postmark to approve the account, since new accounts can only send within their own domain.
2. In Sandbox, set `GT_POSTMARK_TOKEN=POSTMARK_API_TEST`. Postmark accepts these messages without delivering them, which keeps fictional addresses from bouncing. Check the queued and sent records and the activity entry in the isolated project.
3. For live email, first extend the [booking login](../deploy/booking/install.sql) to the email queue and add the token to the service, because live mode currently sends none ([D-104](decisions.md#d-104--limited-login-for-the-booking-page)). Apply the email migration at the same time. Checkout also opens without them ([D-084](decisions.md#d-084--checkout-without-email-settings)), and then sends no email. Make one real booking to an inbox you control. Confirm that it arrives outside spam and that replies reach the office.

## Page design

**Live since December 24, 2026** ([D-111](decisions.md#d-111--phone-first-payment-page)). Styles are in [book.css](../app/book/book.css), written for phones first.

| Screen | What the customer sees |
| --- | --- |
| Dates | Both plans with prices, arrival and departure in one card, and the total on the button. |
| Details | On phones, dates and total above the form. Refund terms and agreement together, then the payment button with the price. |
| Unfinished or checking | One column with a status icon, the message and the next step. |
| Confirmed | A parking pass with the confirmation number, dates, amount paid and directions. |

Keep fields at 16px or larger, because iPhones zoom in on smaller ones. Keep buttons at least 44px tall. Check 320, 360, 390 and 1280px after changes, and the confirmation on a real iPhone.

## New-booking alerts

**Built and tested, not live.** The owner gets one email for each new paid online booking ([D-110](decisions.md#d-110--email-the-owner-about-new-online-bookings)). Customer [confirmation emails](#confirmation-emails) stay on hold and are separate.

- **What it says.** Confirmation number, space, plan, dates and amount paid. It names no customer. Staff find the driver and truck under **Front desk → Activity**.
- **How it is sent.** The [alert migration](../supabase/migrations/20261224072437_booking_alerts.sql) queues the alert in the same transaction that posts the stay. The every-minute cleanup sends it through Postmark, so it normally leaves within a minute or two of the payment being recorded.
- **When it fails.** The booking, cleanup and health check are unaffected. It is tried six times over about 75 minutes, then a shift note says the alert was not delivered. An address Postmark refuses leaves the note at once. If Postmark accepts an email but its reply is lost, a second copy can arrive.
- **What it leaves out.** Payments that confirm no space, extra payments and refunds still appear only as shift notes. Walk-ins and desk reservations send nothing.
- **Tests.** The [alert test](../tests/booking-alert.mjs) uses fictional bookings and a simulated Postmark. The [real Postgres test](../tests/postgres-booking.mjs) checks access and that overlapping cleanups send one alert. Postmark's test mode accepted the message format without delivering it.

To turn it on, each step needing the owner's approval:

1. The owner opens a Postmark account, adds the business domain with its DKIM and Return-Path records, and asks Postmark to approve the account. Until then Postmark delivers only to addresses on that domain.
2. Take a verified backup. Rehearse the alert migration and the [access change](../deploy/booking/alerts.sql) on a disposable restore, then apply both. Do not apply the confirmation email migration.
3. Release the booking page. The owner enters the Postmark token through the hidden prompt. Install the [alert settings](../deploy/booking/alerts.conf.example) with the real address, which stays out of Git, then restart the service.
4. Confirm that the next real booking's alert arrives and is not in spam. Bookings paid between steps 2 and 3 are sent then too.

To turn it off, remove the settings file and restart the service.

## Payment and recovery checks

The [December 23 Sandbox check](production.md#december-23-booking-rehearsal) verified missing notices at the database level. The [application release](production.md#december-23-application-release) passed payment-free checks. The [single approved Sandbox payment](production.md#december-23-missing-payment-alert) triggered the expected staff alert. Leave this test exception in place and do not resend the notice or repeat the payment.

- Run `npm run test:book` for isolated Postgres and mocked [Square checkout](https://developer.squareup.com/docs/checkout-api/quick-pay-checkout) calls. With `npm run qa:demo` running locally, run `node tests/book-preview.mjs` for mobile and desktop checks.
- In Sandbox, exercise daily and monthly stays, a blocked or sold-out lot, competing desk and web bookings, an abandoned link, failed payment, duplicate notifications, a mismatched amount and a delayed notification. Verify the hold, receipt, folio, shift notes and daily close in the isolated project. Do not use a real card.
- The browser keeps a random lookup token and a resumable payment link in tab storage. Sandbox and live checkout use separate keys. A redirect cannot confirm payment. The server [retrieves the payment](https://developer.squareup.com/reference/square/payments-api/get-payment) and checks the payment ID, completion, location, order, USD amount and hold. The confirmed stay and Square advance post together. A new guest profile avoids linking strangers to existing customer accounts.
- Square's payment time decides whether a payment was late ([D-083](decisions.md#d-083--payment-review-fixes-and-hold-release)). A payment made before the hold expired is confirmed even if its notification arrives later, as long as the space is still free. A second payment on an order that's already paid keeps the stay and leaves one shift note to check Square and refund the duplicate.
- A customer who presses Back from Square sees **Finish your payment**, with the hold time, **Continue to payment** for the same link, and **Start over**. Start over, like **Change dates** after a checkout attempt, asks the server to delete the Square link. The hold is released only if Square confirms the link's order was cancelled. Otherwise the customer is told to call the office if they paid.
- The payment button appears only after a check says the booking is unpaid. If the page was reloaded while checkout was being prepared, the customer sees **Finish your booking** and can start over, which releases the hold ([D-109](decisions.md#d-109--check-before-offering-payment)).
- If payment is uncertain, check Square and the PMS before taking more money. Review exceptions in shift notes against the Square payment ID. Contact the driver and resolve any rebooking or refund through authorized staff. A PMS correction alone does not issue a Square refund. Reconcile processor refunds and disputes separately.

### Closing checks

Compare the Square location's completed payments and refunds with the PMS by order ID and payment ID. Count booked advances separately from payments under review, the fictional wallet worker and other sales. A [completed Square payment](https://developer.squareup.com/docs/payments-api/refund-payments) can have a full refund. Check the refund status and amount before rebooking or returning any money. Never post a negative PMS receipt for a payment that had no advance.

New checkout links set a [payment note](https://developer.squareup.com/reference/square/checkout-api/create-payment-link) of **GT Parking online reservation**. This label contains no guest or lookup information. If a signed notification for a tagged payment arrives before the order is attached, the endpoint returns 503 for a retry. Investigate repeated failures. The label alone cannot create a stay. Untagged external orders are acknowledged and ignored.

Apply the [refund review migration](../supabase/migrations/20261222230200_online_refund_review.sql) before updating the booking server. When a verified payment lookup includes refund activity, a new booking goes to review without a stay or advance. For an existing confirmed booking, a new cumulative refund amount leaves a shift note without changing the stay or ledger. An initial refund reference with no amount also triggers review. Repeated notices for the same amount leave no further note. Check the actual refund in Square, compare the folio and record the resolution before closing the note. This check depends on payment notifications and does not replace independent refund reconciliation.

The audit reports **open_reviews** for unresolved review and duplicate-payment notes and **open_refund_checks** for confirmed bookings with an open refund note. Closing a note does not issue a refund.

Before changing modes or disabling cleanup, run the [booking audit](../tools/booking-audit.sql) and check the following counts. These are ledger counts. Verify outstanding orders in Square. They do not count toward receipts.

| Field | Meaning |
| --- | --- |
| `active_holds` | Unexpired pending checkouts that still reserve inventory. |
| `active_links` | The subset with an attached Square payment link. |
| `expired_links_due` | Expired links eligible for cleanup now. |
| `expired_links_waiting` | Expired links already claimed or waiting for their next retry. |

Run the read-only [booking audit](../tools/booking-audit.sql) privately. It compares all confirmed bookings with their original online advances, including the amount and Square payment reference. Investigate any discrepancies. The exception_flags count identifies review or extra payments with missing handover references, unexpected online advances or a stay attached to a review order. Investigate archived or edited notes before treating a flag as a posting error. Review orders and extra payments are historical counts, including resolved cases. Compare the same orders with Square separately. The gross total excludes refunds, fees and disputes and is not a payout balance.

After the [cleanup migration](../supabase/migrations/20261222230100_rotate_expired_booking_links.sql), each run claims up to 25 due links. Unresolved links become eligible again after five minutes. The reported remaining count covers only that batch. Check repeated failures against Square before intervening. Inventory still releases at the original expiry.

If deleting a link returns 404 or only the matching link ID, the server checks the original order ID, location and canceled state before recording cancellation. An open order with a missing link needs investigation. Check every tender and outstanding fulfillment before [updating the Square order](https://developer.squareup.com/docs/orders-api/manage-orders/update-orders). Never cancel a paid order to solve a missing link. See the [Sandbox cases](production.md#sandbox-payment-exceptions).

### Late or missing notices

Apply the [migration](../supabase/migrations/20261222230500_unreported_online_payments.sql) before updating the booking server. If a paid order has no verified notice ten minutes after its hold ended, cleanup leaves one shift note starting **Square shows payment**. No space is confirmed and nothing is posted. Check Square's webhook delivery log first and resend the event if possible. A resent notice can still confirm an on-time payment while the space is free. Otherwise contact the driver, then rebook or refund. Close the note once settled. See [D-095](decisions.md#d-095--late-and-missing-payment-notices).

With Edge installed, run `node tests/checkout-return.mjs` to check the return from Square and unfinished or interrupted checkouts at phone and desktop widths. It starts its own local server with placeholder settings (`BUILT=1` uses an existing build instead, which is faster) and contacts neither Square nor a database.

### Staff screen rehearsal

Use a disposable staff account and the isolated booking project. Leave shared staging pointed at its own staff database. Pick an open Eastern day with only Square advances on reservations still in Reserved status. The check expects one receipt per stay.

1. Run the [booking audit](../tools/booking-audit.sql) and compare the order and payment IDs, USD amounts and refunds with Square. Run the [fixture query](../tools/booking-staff-fixtures.sql) for the same day. Confirm that the count and cents agree. Keep the encoded output private.
2. Start the app on loopback with `npx next dev --webpack -H 127.0.0.1 -p 3199`. Set `NEXT_PUBLIC_DEMO=false`, `NEXT_PUBLIC_LOCAL_TRIAL=false` and use only the isolated project's URL and publishable key for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Leave checkout and mail settings unset for this staff server.
3. In a separate test process set `QA_BOOKING_URL` to that same Supabase URL, `QA_BOOKING_FIXTURES` to the query's one-line value, and `QA_STAFF_EMAIL` and `QA_STAFF_PASSWORD` to the temporary staff credentials. Run [node tests/booking-staff.mjs](../tests/booking-staff.mjs) with Edge installed. Keep service keys out of both processes.
4. The test checks paid arrivals, agreed and received amounts, balances, receipt IDs and employee totals at two widths. It enters an incorrect count, checks the required explanation, corrects the count and signs out. It blocks parking writes. Stop the local server and remove temporary access.

Run `npm run test:book` for the separate save test in disposable Postgres. It submits the six amounts, rejects an unexplained shortage and prevents closing the unchanged day twice.

## Website handoff

The public [reservation request form](https://gttruckparking.com/#reserve) is the customer path while payments are in Sandbox. It offers daily and monthly parking. Submitting a request does not reserve inventory or collect money. Staff confirm availability, pricing and payment instructions. The staff app and website deploy separately.

### Reserve space online button on Netlify

The owner approved the **Reserve online** links and they were [published on December 23](online-launch.md#step-4-result). The steps below apply to later changes.

On December 22, 2026 the header and reservation section both linked to Sandbox. Both links and the weekly offer were removed from the published site. The old checkout address now redirects to the request form. Employees use [private Sandbox checkout](#private-sandbox-checkout). Do not link the public site to Sandbox, the preview or the wallet test.

1. **Before a change**, select the Netlify project for gttruckparking.com. Download the latest published source from the production deployment and keep a private rollback copy. The complete site includes fleet accounts, both form confirmation pages and assets. Do not upload just the homepage.
2. **While checkout is paused**, retain the hero, plan and mobile links to `#reserve`. Preserve the form's POST method, Netlify detection, hidden fields and confirmation path. Keep the name `gt-parking-reservation`. Run [node tests/public-request.mjs](../tests/public-request.mjs) with Edge installed. This checks the deployed website at phone and desktop widths. It reads the confirmation page directly and never submits the form. It cannot verify Netlify delivery.
3. **Before restoring checkout links**, obtain launch approval, complete the [release review](production.md#release-review), agree on cancellation and refund terms and verify the real inventory, payment location, webhook processing and hold cleanup. Check current prices and promotion dates. Leave the request form and telephone contact available.
4. **At launch**, add the approved checkout link to the header and reservation section of the latest source. Check keyboard focus, mobile layout and the daily and monthly plans. Update the prelaunch test to check the approved destination. Publish the full site and verify it at the public domain. Check Netlify form processing with a separately authorized test request.
5. **To reverse a release**, restore a known request-only version in Netlify Activity and run the public check. The version immediately before the December 22 removal exposed Sandbox links and weekly pricing. Do not republish it unchanged.

Removing links does not stop direct checkout attempts. For an operational pause, stop new checkouts at the proxy while preserving webhook delivery, status checks and cleanup. Reconcile outstanding links and payments before disabling the server configuration.
