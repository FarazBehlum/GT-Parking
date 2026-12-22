# Online booking and Square checkout

[Booking preview](https://app.gttruckparking.com/book/preview) · [Decision](decisions.md#d-078--online-reservations) · [Release review](production.md#release-review)

The preview uses a fictional driver, simulated availability and simulated payment. It never submits customer details. While checkout is disabled, `/book` sends customers back to the [current request form](https://gttruckparking.com/#reserve) and `POST /book/api` returns 503.

## Register the notification URL

In the Square Developer Console, select **Sandbox → Webhooks → Subscriptions → Add subscription**. For GT Parking staging, use `https://app.gttruckparking.com/book/api?webhook` and select `payment.created` and `payment.updated`. Keep the query string unchanged. For another deployment, use its own origin. [Save the subscription](https://developer.squareup.com/docs/webhooks/step2subscribe) to obtain the signature key. Store that key privately on the server for this subscription.

GET and HEAD verify connectivity. Before checkout is configured, an empty unsigned POST or an unsigned `{}` also checks connectivity. No setup check creates a reservation, stores data or contacts Square. Payment notifications return an error until the server can verify them and record payments. Use Sandbox verification for a delivery test before setting up a separate booking database. Keep live payments disabled during testing.

## Verify the Sandbox connection

To verify delivery only, use `GT_BOOKING_MODE=sandbox-verify`, `GT_BOOKING_ORIGIN` and the subscription's Sandbox `GT_SQUARE_WEBHOOK_KEY` on the server. Keep the access token separate from the web process in this mode. Only use the test subscription. A [Square test event](https://developer.squareup.com/reference/square/webhook-subscriptions-api/test-webhook-subscription) for each of `payment.created` and `payment.updated` should return HTTP 200. A wrong signature must fail. The handler reports verified delivery without logging the payload, creating a hold, posting money or connecting to the employee database. The public booking URL continues to send visitors to the existing request form. Switch to the isolated checkout environment below to test a paid stay end to end.

## Apple Pay

The server requests Apple Pay on each new [Square checkout link](https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations) alongside card payment. Both use the same amount and verified payment flow. Square handles the wallet on its own page. The preview simulates payment. Sandbox links omit email autofill because placeholder addresses can fail Square's validation.

Before launch, review [Square payment link settings](https://squareup.com/help/us/en/article/8364-customize-square-payment-links) and verify presentation in Safari with an eligible Apple device. Square's [Checkout Settings API](https://developer.squareup.com/docs/checkout-api/checkout-settings) does not support Sandbox. An enabled link flag alone does not demonstrate a wallet transaction.

## iPhone wallet test

Square's [hosted Sandbox checkout](https://developer.squareup.com/docs/checkout-api/guidelines-and-limitations) does not process Apple Pay payments. For an actual wallet prompt use a temporary invitation to `/book/test` in Safari on an eligible iPhone. Keep the entire link including its fragment. Choose dates, use the prefilled fictional details and continue to the payment step. Apple Pay uses a valid card already in Wallet. Square's [Web Payments SDK Sandbox](https://developer.squareup.com/docs/web-payments/apple-pay) does not charge the card. The separate **Use Square’s test card** option exercises the rest of the flow without Apple Pay. Success produces a `TEST-` confirmation. No real space is reserved.

The web domain must show **Verified** under **Apple Pay → Web** in the Sandbox Developer Console. Keep Square's original verification file at `/.well-known/apple-developer-merchantid-domain-association` across releases. Serve it unchanged with an HTTPS 200 and no redirect. The [native iOS settings](https://developer.squareup.com/docs/in-app-payments-sdk/add-digital-wallets/apple-pay) are for an app built with the In-App Payments SDK.

This trial requires `sandbox-verify`, an independently started [test worker](../tools/square-wallet-sandbox.mjs), and a private invitation. The worker uses the application's migrations in a disposable in-memory Postgres database, a local Unix socket and only Square's Sandbox API. Start a single worker from the application root with Node 22.18 or newer. Keep the Sandbox configuration and temporary invite in owner-only files outside Git. Choose a random 32-character lowercase hexadecimal invitation and an expiry of at most eight days. Stock the test with fictional data only. The worker limits attempts and expires automatically. Stopping it clears the test ledger. Do not add test secrets or private links to Git or logs.

Run `node tests/wallet-trial.mjs` with `GT_BOOKING_MODE=sandbox-verify` on the fictional QA server to check phone layouts and mocked authorization. Verify a physical device separately.

## Prices and stay dates

The [online rates](../app/book/options.ts) are final USD amounts in cents. They remain in effect until changed. The database computes the total again from the server's rate table before holding a space. Existing holds retain their quoted amount.

| Plan | Price | Period |
| --- | ---: | --- |
| Daily | $30 | Eastern departure date minus arrival date, minimum one day, up to 31 days |
| Monthly | $750 | Through the day before the next monthly anniversary, with manual renewal |

A single checkout pays the entire stay. There is no manual 5% fee, split payment or recurring charge. Online customers do not sign in to the employee application or choose a numbered space.

## Isolated sandbox

Set up on 2026-12-22: staging runs checkout in `sandbox` mode against a separate Supabase test project. See the [staging record](production.md#current-staging-host).

1. Use a separate Supabase test project with fictional data. Apply the project migrations in order, including the [online checkout migration](../supabase/migrations/20261222001007_online_reservation_checkout.sql). Keep public signups disabled. Use a dedicated test Auth user with a matching disabled employee named `Online reservations`. This identity attributes transactions in reports. Keep it disabled. Do not reuse an employee's account.
2. Use a dedicated HTTPS test deployment. Point the checkout server at the isolated project with a different URL from the employee app configured on that deployment. Inspect resulting records in the isolated project or in a separate test employee app pointed at that same test project. Configure server-only environment variables at runtime. Keep credentials out of Git, client environment variables, logs and chat. Restart after setting or rotating them.
3. Configure a Square Sandbox [webhook](https://developer.squareup.com/docs/webhooks/step3validate) for `payment.created` and `payment.updated`. Use the exact notification URL formed by appending `/book/api?webhook` to the HTTPS origin. Preserve the raw request body and query string through the proxy.
4. Have a private scheduler POST to `/book/api?cleanup` every minute, sending the cron secret as a Bearer token. Monitor failures and nonzero remaining counts. Holds stop blocking inventory at expiry even if the scheduler fails. The job attempts to delete unused Square links, then clears abandoned guest details after one day. A paid order arriving after expiry goes to staff review.
5. Keep the proxy's client IP header authoritative. Limit request sizes and checkout traffic at the edge, including across app replicas. The application adds a per-process throttle and rejects duplicate pending checkouts by phone or plate.

| Server variable | Value |
| --- | --- |
| `GT_BOOKING_MODE` | Leave unset to disable checkout. Use `sandbox-verify` for signed delivery checks, `sandbox` for isolated checkout and `production` only at launch. |
| `GT_BOOKING_ORIGIN` | Exact HTTPS origin of this deployment, without a trailing slash |
| `GT_BOOKING_SUPABASE_URL` | Isolated project URL in sandbox, same as `NEXT_PUBLIC_SUPABASE_URL` in production |
| `GT_BOOKING_SUPABASE_KEY` | Server secret key for that project |
| `GT_BOOKING_ACTOR_ID` | Dedicated disabled employee UUID in that project |
| `GT_SQUARE_ACCESS_TOKEN` | Square API token for the selected environment with payment read and checkout order permissions |
| `GT_SQUARE_LOCATION_ID` | Matching Square location |
| `GT_SQUARE_WEBHOOK_KEY` | Signature key for this exact notification subscription |
| `GT_BOOKING_CRON_SECRET` | Random secret of at least 24 characters for the scheduler |
| `GT_POSTMARK_TOKEN` | Postmark server token for [confirmation emails](#confirmation-emails). Use `POSTMARK_API_TEST` in Sandbox. Optional in every mode ([D-084](decisions.md#d-084--checkout-without-email-settings)). On hold with [emails](#confirmation-emails). |
| `GT_MAIL_FROM` | `GT Truck Parking <reservations@gttruckparking.com>` |

## Confirmation emails

**On hold since 2026-12-22.** The owner paused Postmark and the email system. The code below is in place but not deployed, and its migration isn't applied. Don't set it up until the owner resumes it.

Each verified booking gets one confirmation email through [Postmark](https://postmarkapp.com/developer/user-guide/send-email-with-api) ([D-082](decisions.md#d-082--booking-confirmation-emails)). The [email migration](../supabase/migrations/20261222200000_booking_confirmation_emails.sql) queues the message in the same transaction that posts the stay. The every-minute cleanup run sends it, so a slow email service never affects a payment notification. Payments that go to staff review get no email.

The email shows the confirmation number, plan, dates, plate, amount paid and office phone. Replies go to the office email. Sent emails appear in team activity. Failed sends are retried for up to a day. An address Postmark rejects, or a message still unsent after six attempts or a day, leaves a shift note asking staff to call the driver with the confirmation number.

Before launch:
1. Create a Postmark server and add the business domain as a sender. Add its DKIM and Return-Path records and a DMARC record at the DNS provider. Ask Postmark to approve the account, since new accounts can only send within their own domain.
2. In Sandbox, set `GT_POSTMARK_TOKEN=POSTMARK_API_TEST`. Postmark accepts these messages without delivering them, which keeps fictional addresses from bouncing. Check the queued and sent records and the activity entry in the isolated project.
3. In production, set the live token and sender, and apply the email migration at the same time. Checkout also opens without them ([D-084](decisions.md#d-084--checkout-without-email-settings)), and then sends no email. Make one real booking to an inbox you control. Confirm that it arrives outside spam and that replies reach the office.

## Payment and recovery checks

- Run `npm run test:book` for isolated Postgres and mocked [Square checkout](https://developer.squareup.com/docs/checkout-api/quick-pay-checkout) calls. With `npm run qa:demo` running locally, run `node tests/book-preview.mjs` for mobile and desktop checks.
- In Sandbox, exercise daily and monthly stays, a blocked or sold-out lot, competing desk and web bookings, an abandoned link, failed payment, duplicate notifications, a mismatched amount and a delayed notification. Verify the hold, receipt, folio, shift notes and daily close in the isolated project. Do not use a real card.
- The browser stores only a random lookup token in tab storage for the return from Square. A redirect cannot confirm payment. The server [retrieves the payment](https://developer.squareup.com/reference/square/payments-api/get-payment) and checks the payment ID, completion, location, order, USD amount and hold. The confirmed stay and Square advance post together. A new guest profile avoids linking strangers to existing customer accounts.
- Square's payment time decides whether a payment was late ([D-083](decisions.md#d-083--payment-review-fixes-and-hold-release)). A payment made before the hold expired is confirmed even if its notification arrives later, as long as the space is still free. A second payment on an order that's already paid keeps the stay and leaves one shift note to check Square and refund the duplicate.
- A customer who presses Back from Square sees **Finish your payment**, with the hold time, **Continue to payment** for the same link, and **Start over**. Start over, like **Change dates** after a checkout attempt, asks the server to delete the Square link. The hold is released only if Square confirms the link's order was cancelled. Otherwise the customer is told to call the office if they paid.
- If payment is uncertain, check Square and the PMS before taking more money. Review exceptions in shift notes against the Square payment ID. Contact the driver and resolve any rebooking or refund through authorized staff. A PMS correction alone does not issue a Square refund. Reconcile processor refunds and disputes separately.

### Closing checks

Compare the Square location's completed payments and refunds with the PMS by order ID and payment ID. Count booked advances separately from payments under review, the fictional wallet worker and other sales. A [completed Square payment](https://developer.squareup.com/docs/payments-api/refund-payments) can have a full refund. Check the refund status and amount before rebooking or returning any money. Never post a negative PMS receipt for a payment that had no advance.

New checkout links set a [payment note](https://developer.squareup.com/reference/square/checkout-api/create-payment-link) of **GT Parking online reservation**. This label contains no guest or lookup information. If a signed notification for a tagged payment arrives before the order is attached, the endpoint returns 503 for a retry. Investigate repeated failures. The label alone cannot create a stay. Untagged external orders are acknowledged and ignored.

Apply the [refund review migration](../supabase/migrations/20261222230200_online_refund_review.sql) before updating the booking server. When a verified payment lookup includes refund activity, a new booking goes to review without a stay or advance. For an existing confirmed booking, a new cumulative refund amount leaves a shift note without changing the stay or ledger. An initial refund reference with no amount also triggers review. Repeated notices for the same amount leave no further note. Check the actual refund in Square, compare the folio and record the resolution before closing the note. This check depends on payment notifications and does not replace independent refund reconciliation.

The audit reports **open_reviews** for unresolved review and duplicate-payment notes and **open_refund_checks** for confirmed bookings with an open refund note. Closing a note does not issue a refund.

Run the read-only [booking audit](../tools/booking-audit.sql) privately. It compares all confirmed bookings with their original online advances, including the amount and Square payment reference. Investigate any discrepancies. The exception_flags count identifies review or extra payments with missing handover references, unexpected online advances or a stay attached to a review order. Investigate archived or edited notes before treating a flag as a posting error. Review orders and extra payments are historical counts, including resolved cases. Compare the same orders with Square separately. The gross total excludes refunds, fees and disputes and is not a payout balance.

After the [cleanup migration](../supabase/migrations/20261222230100_rotate_expired_booking_links.sql), each run claims up to 25 due links. Unresolved links become eligible again after five minutes. The reported remaining count covers only that batch. Check repeated failures against Square before intervening. Inventory still releases at the original expiry.

If deleting a link returns 404 or only the matching link ID, the server checks the original order ID, location and canceled state before recording cancellation. An open order with a missing link needs investigation. Check every tender and outstanding fulfillment before [updating the Square order](https://developer.squareup.com/docs/orders-api/manage-orders/update-orders). Never cancel a paid order to solve a missing link. See the [Sandbox cases](production.md#sandbox-payment-exceptions).

### Staff screen rehearsal

Use a disposable staff account and the isolated booking project. Leave shared staging pointed at its own staff database. Pick an open Eastern day with only Square advances on reservations still in Reserved status. The check expects one receipt per stay.

1. Run the [booking audit](../tools/booking-audit.sql) and compare the order and payment IDs, USD amounts and refunds with Square. Run the [fixture query](../tools/booking-staff-fixtures.sql) for the same day. Confirm that the count and cents agree. Keep the encoded output private.
2. Start the app on loopback with `npx next dev --webpack -H 127.0.0.1 -p 3199`. Set `NEXT_PUBLIC_DEMO=false`, `NEXT_PUBLIC_LOCAL_TRIAL=false` and use only the isolated project's URL and publishable key for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Leave checkout and mail settings unset for this staff server.
3. In a separate test process set `QA_BOOKING_URL` to that same Supabase URL, `QA_BOOKING_FIXTURES` to the query's one-line value, and `QA_STAFF_EMAIL` and `QA_STAFF_PASSWORD` to the temporary staff credentials. Run [node tests/booking-staff.mjs](../tests/booking-staff.mjs) with Edge installed. Keep service keys out of both processes.
4. The test checks paid arrivals, agreed and received amounts, balances, receipt IDs and employee totals at two widths. It enters an incorrect count, checks the required explanation, corrects the count and signs out. It blocks parking writes. Stop the local server and remove temporary access.

Run `npm run test:book` for the separate save test in disposable Postgres. It submits the six amounts, rejects an unexplained shortage and prevents closing the unchanged day twice.

## Website handoff

Complete the release review, confirm cancellation terms, test webhook delivery and cleanup, then configure production with the matching credentials and migration. Replace the website's $700 monthly estimate and dated promotion with the rates above. Point its main booking button to [Book and pay](https://app.gttruckparking.com/book) only after confirming checkout is enabled. Keep a phone or request-form fallback. The preview URL is for testing only.

### Reserve space online button on Netlify

The public website at gttruckparking.com is one page hosted on Netlify. Its source isn't in this repository. Today it has three **Reserve Your Spot** buttons (header, hero, offer card) that scroll to the request form in `#reserve`. The form posts to Netlify Forms as `gt-parking-reservation` and then shows `/reservation-received`.

**When.** Add the button only after production checkout is open and the release review has passed. Until then, `/book` sends visitors back to `gttruckparking.com/#reserve`, so the button would just loop. Never link the public site to `/book/preview` or `/book/test`.

1. **Find where the site comes from.** In the Netlify dashboard, open the gttruckparking.com site and go to **Site configuration → Build & deploy → Continuous deployment**.
   - If a Git repository is linked, edit the page in that repository.
   - If none is linked, the site was uploaded by hand. Open **Deploys**, choose the latest **Published** deploy and download its files from the deploy's options menu. Keep a copy of that download. It's your rollback.
2. **Add the button.** In `index.html`, inside `<div class="reserve-info">`, right after the `<p class="sub">` paragraph, add:
   ```html
   <p><a class="btn blue" href="https://app.gttruckparking.com/book">Reserve space online</a></p>
   <p>Book and pay in a few minutes: $30 a day or $750 for the first month. Prefer to talk first? Send the request form or call us.</p>
   ```
   Change the header's **Reserve Your Spot** link to the same address with the label **Reserve space online**. Keep the hero and offer buttons pointing to `#reserve`, so the request form and phone number stay one tap away.
3. **Fix the prices on the page.** Search `index.html` for `700`. The estimate script still says "standard rate $700/month". Change it to $750 for the first month. Change the section heading from "Online reservation request" to wording that covers both ways to book. The grand opening offer hides itself after December 31, 2026. Leave it unless the rates change.
4. **Check it before publishing.** Open the edited `index.html` in a browser. At phone width, check that the button is full size and easy to tap, that it can be reached with the Tab key and shows a focus outline, and that the form still looks right.
5. **Publish.**
   - From Git: commit and push. Open the deploy preview Netlify builds, check it, then publish.
   - By hand: on **Deploys**, drag the whole site folder onto the drop area. Include every file you downloaded, with the form markup unchanged, so Netlify still detects the form and keeps `/reservation-received`.
6. **Verify the live site.** The button opens **When are you parking?** on `app.gttruckparking.com/book` and doesn't come back to the website. Make one test request with the form and confirm it appears under **Forms** in Netlify. Check the page on a phone.
7. **Roll back or pause.** On **Deploys**, open the previous deploy and choose **Publish deploy**. Or point the button back to `#reserve` and publish again. Pausing the website button doesn't stop checkout. Follow the next paragraph for that.

To pause new bookings, send website traffic back to the request form and stop new checkout attempts at the proxy while preserving webhook delivery, status checks and cleanup. Reconcile outstanding links and payments before disabling the server configuration.
