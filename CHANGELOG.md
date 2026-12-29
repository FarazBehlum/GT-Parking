# Change log

## Pending combined payments

- Save invoice membership and record a payment across its selected stays and billing periods with a proportional preview, duplicate protection and linked receipts.

## 2026-12-29 · Combined invoices

- Admins and managers can combine selected stays from different customer profiles in one PDF or email draft.

## 2026-12-29 · Customer consolidation

- Added duplicate profile previews, company membership and selective transfers with role checks and customer history.

## 2026-12-29

- Added an admin [employee contributions report](docs/requirements.md#employee-contributions) with individual action and payment detail, monthly trends, shift receipts, exceptions, arrival outcomes, open assignments and retention.

## 2026-12-26

- Set the [online daily price](docs/decisions.md#d-119--online-daily-price) to $40 before tax. One day totals $42.80 at 7% and $42.90 at 7.25%. Monthly pricing remains $750 before tax.

- Online prices are now set before sales tax ([D-118](docs/decisions.md#d-118--online-prices-before-sales-tax)). Checkout adds Florida sales tax on its own line: 7% now and 7.25% from January 1, 2027, when Broward County's new surtax starts. A $50 day comes to $53.50, then $53.63. Tested with fictional bookings at phone and desktop widths. [Live since 12:51 PM](docs/production.md#december-26-sales-tax-release) with the owner's approval. **No paid booking has come in at the new prices yet.**

## 2026-12-25

- The [daily backup](README.md#automatic-daily-backup) now restarts OneDrive once by itself if it stops uploading, and raises the alert only if that does not help ([D-116](docs/decisions.md#d-116--restart-a-stalled-onedrive)). Tested with fictional files and a stand-in program that was closed, running or stuck. A full scheduled run then passed its restore test, uploaded and checked in. **The restart has not yet been needed with the real OneDrive.**

- Found why alert emails kept going up and down since the evening of December 24. They match the [payment receiver's check](docs/receiver-installation.md#repeated-failures-on-december-25), not the backup's. The receiver refused $0 sales from the Square register, so Square kept resending them. It now accepts them as unrelated to bookings, and still refuses a $0 payment on a booking. No online booking payment was missed. Tested with fictional data, then [installed on the live receiver](docs/receiver-installation.md#repeated-failures-on-december-25) at 10:06 PM with the owner's approval, after a verified backup. **No $0 sale has come in since, so the live fix has not been seen handling one.**

- The 9 PM [daily backup](README.md#automatic-daily-backup) failed three tries because employees were using the app while it read. It now reads all records at one moment, so work at the desk no longer stops it ([D-117](docs/decisions.md#d-117--back-up-while-employees-work)). Tested with fictional records changing nonstop. Two full backups later that night passed, uploaded and checked in, the second with this change.

- Lowered the [online daily rate](docs/decisions.md#d-115--online-daily-rate) from $100 to $50 for new bookings. Verified live at phone and desktop widths.

## 2026-12-24

- The 9 PM [daily backup](README.md#automatic-daily-backup) passed its restore test but its encrypted copy did not upload, because OneDrive on the PC had stalled. The failure alert reached the owner. OneDrive was restarted, the copy uploaded, and a second full backup passed and checked in. No files were deleted. The README now says what to do if this happens again.

- The staff screen now [stays open through a lost connection](README.md#if-the-connection-drops), at the owner's request after an audit ([D-114](docs/decisions.md#d-114--keep-the-screen-through-a-lost-connection)). One missed refresh used to close it, lose a half-entered payment and could sign the employee out. A refusal from the server still closes it. The [connection test](tests/connection.mjs) covers phone and desktop widths with fictional data. **Not live yet.** No database change.

- Fixed the [block test](tests/block-open.mjs), which failed after 9 PM Eastern because its driver shared a plate with a truck in the fictional lot. Only the test changed.

- Corrected outdated status text in the [README](README.md#online-reservations), [production checklist](docs/production.md#release-review), [roadmap](docs/roadmap.md#open-questions-before-live-use), [booking guide](docs/online-booking.md) and [handoff](HANDOFF.md). They now say the staff app is in use and online booking takes real payments. **Removed instructions to run account tests against the live staff app.** Marked [blocking a space reserved later](README.md#block-a-space) as not live. Added two open questions on the website price and the 24-hour day.

- [Refunds and corrections](README.md#refunds-and-corrections) now show the amount paid, already returned and left on the receipt, with a **Use full amount** button, at the owner's request ([D-113](docs/decisions.md#d-113--show-the-paid-amount-when-refunding)). Tested with fictional data on phone and desktop widths. Put on the [live staff app](docs/production.md#december-24-refund-amounts-release) on December 24 with owner approval, after a verified backup. No database change. Also fixed the fictional demo failing after a code reload.

- Added **[Third-party site](README.md#third-party-site-payments)** as a payment method, at the owner's request ([D-112](docs/decisions.md#d-112--third-party-site-payments)), for drivers who pay on another company's site. It has its own line in payments and reports. Daily close shows it without asking for a count. Tested with fictional data. Put on the [live staff app](docs/production.md#december-24-third-party-site-release) on December 24 with owner approval, after a verified backup and a [rehearsal](tools/live-backup.mjs) on its restored copy. That release leaves out blocking spaces reserved for later and the new booking alert.

- Redesigned the [online booking and payment page](docs/online-booking.md#page-design), phone first, at the owner's request ([D-111](docs/decisions.md#d-111--phone-first-payment-page)). Phones now show the dates and total before the payment button, and the confirmation is a parking pass that fits one screenshot. Prices, holds, terms and payment handling are unchanged. The [return test](tests/checkout-return.mjs) now waits for the page to start, because it could act too early and fail. Tested with fictional data. Put on the live booking page on December 24 with owner approval, after a verified backup. A follow-up lets the header wrap with very wide fonts and corrects a layout check that failed on GitHub. **That follow-up is not live yet.**

- Fixed the [wallet trial test](tests/wallet-trial.mjs), which still used the $30 day rate and had failed GitHub's checks since the [temporary $100 rate](docs/decisions.md#d-108--temporary-online-day-rate). It now follows the page's price. Only the test changed.

- Built an [email alert for new online bookings](docs/online-booking.md#new-booking-alerts) at the owner's request ([D-110](docs/decisions.md#d-110--email-the-owner-about-new-online-bookings)). It names no customer. Tested on fictional bookings and a disposable Postgres. **Not live yet.** It needs a Postmark account and approval of the database change and release.

- Fixed two [unfinished checkout](docs/online-booking.md#payment-and-recovery-checks) problems on the booking page ([D-109](docs/decisions.md#d-109--check-before-offering-payment)). The payment button now appears only after a check says the booking is unpaid. A customer who reloads while checkout is being prepared can release the hold and start again. Tested with simulated replies on phone and desktop. Put on the live booking page on December 24 with owner approval, after a verified backup.

- Raised the online daily price from $30 to **$100**, temporarily, at the owner's request ([D-108](docs/decisions.md#d-108--temporary-online-day-rate)). The $750 monthly price and front desk rates are unchanged.

- Staff can [block a space](README.md#block-a-space) that is open now but reserved for a later day ([D-107](docs/decisions.md#d-107--block-spaces-reserved-later)). Before, any later reservation hid the button, so the advice to block spaces to keep them from online customers did not work. Tested on fictional data and a restored backup. **Not on the live app yet.**

- Started the [automatic daily backup](README.md#automatic-daily-backup) of the live staff database with owner approval ([D-106](docs/decisions.md#d-106--automatic-daily-backup)). The first scheduled run passed its restore test and its encrypted copy reached OneDrive. The alerts were first connected to the payment receiver's check by mistake, so the first test emails were about that check. They now use a separate check, and a deliberate failure and a good scheduled run both reached the owner by email. The backup tool now asks for one fixed output format, because the database command answered differently outside an AI session and the first scheduled tries failed.

## 2026-12-23

- **Opened [online booking](docs/online-launch.md#step-4-result) to customers** with owner approval ([D-105](docs/decisions.md#d-105--online-booking-opened)) and added **Reserve online** to gttruckparking.com. The request form and phone number stay. Added a [check of the public booking page](tests/public-booking.mjs) that holds nothing.

- Completed [launch step 3](docs/online-launch.md#step-3-result). The owner made the first real online booking with Apple Pay, then refunded and cancelled it. Each record appeared once. Private access is removed and customers still see the request form. The proxy template now serves the booking page's tab icon.

- Completed [launch step 2](docs/online-launch.md#step-2-result) with owner approval. The booking page and its limited login are installed and closed to customers, and Square's Production payment notices now go to the receiver. No online payment has been taken. Backups before and after matched.

- Built [launch step 1](docs/online-launch.md#step-1-result): a [limited database login](docs/decisions.md#d-104--limited-login-for-the-booking-page) for the booking page, its own service, payment notice routing, a pause switch and private owner access. Nothing is installed or open.

- Wrote the [online payment launch plan](docs/online-launch.md) and recorded [D-103](docs/decisions.md#d-103--launch-first-then-keep-testing). Nothing was built or opened.

- Installed the [payment receiver](docs/receiver-installation.md#stage-3-result) on the server with owner approval. Only the server itself can reach it. The health check is on and the owner received its test alert and recovery emails. Checkout, the Production webhook, live payments and customer emails stay off.

- Recorded [D-102](docs/decisions.md#d-102--receiver-alerts-by-email): payment receiver alerts go by email. The [alert check-in](docs/receiver-installation.md#alerts) uses Healthchecks.io.

- Added the [payment receiver's limited login and two empty tables](docs/receiver-installation.md#stage-2-result) to the live staff database with owner approval. Verified backups before and after showed no changes to customer, rental or payment records.

- Prepared the [receiver database change](docs/receiver-installation.md#stage-2-preparation) on a fresh backup. Recorded [D-101](docs/decisions.md#d-101--online-bookings-use-the-staff-database). No live change.

- Built and rehearsed the [payment receiver](docs/receiver-installation.md#stage-1-results) with owner approval. Extended the live backup to cover its access. Nothing was installed.

- Drafted the [payment receiver installation plan](docs/receiver-installation.md) for owner review. Nothing was installed.

- Stored the Square Production credentials encrypted on the server and [checked them read-only](docs/production.md#december-23-square-credential-check). The Production webhook stays disabled. No deployment or live payment.

- Released the [custom daily rate](docs/production.md#december-23-custom-rate-release) to the live staff app with owner approval. Verified backups before and after showed no missing records.

- Rehearsed the [custom daily rate update](docs/production.md#december-23-custom-rate-rehearsal) on a restored copy of a fresh live backup. Existing records matched. No hosted changes.

- Added a [custom daily rate](README.md#custom-daily-rate) for walk-ins, reservations, group bookings, backdated check-ins and rate changes. Tested on fictional data only. The hosted staff app still needs its [database update](supabase/migrations/20261223200000_custom_daily_rate.sql), a verified backup and the owner's approval.

- Verified encrypted credential delivery with five fictional values in a temporary Linux service. The [receiver](docs/online-booking.md#square-production-preparation) remains undeployed.

- Verified the Square Production location and associated merchant by read-only API. Rehearsed fictional Linux credentials and corrected the [loader](tools/receiver-credentials.mjs) for systemd access lists. No deployment.

- Cross-checked Square account and location displays. Prepared [encrypted credential handling](docs/online-booking.md#square-production-preparation) and fictional integration tests without installing anything.

- Reviewed hosted booking permissions without changes and prepared [Square payment verification](docs/online-booking.md#square-production-preparation) with simulated responses.

- Tested a restricted payment receiver login with independent local PostgreSQL connections. See [permissions and remaining checks](docs/online-booking.md#square-production-preparation).

- Verified simultaneous payment handling on two disposable PostgreSQL clusters using fictional records and independent connections. See [test details](docs/online-booking.md#square-production-preparation).

- Rehearsed signed payment reconciliation, duplicate protection and rollback using fictional data only. No deployed changes.

- Added an offline Square Production receiver rehearsal and [launch checks](docs/online-booking.md#square-production-preparation). No deployment or payment processing.

- Verified the Apple Pay domain in Square Production. Checkout remains closed and the Production webhook remains disabled.

- Created and verified a [disabled Square Production subscription](docs/production.md#december-23-disabled-production-webhook). Checkout stays closed.

- Prepared [Square webhook reachability and Apple Pay domain verification](docs/production.md#december-23-square-setup-checks) on the closed customer host. Payment notifications are not acknowledged.

- Set up [DNS, TLS and closed routing](docs/production.md#december-23-closed-customer-hostname) for the booking hostname. Verified certificate renewal and the existing request form.

- Applied the approved [employee hold limits](docs/production.md#december-23-employee-hold-limits) and verified unchanged records against restored backups before and after the migration.

- [Updated the private app](docs/production.md#december-23-network-limit-release) after a verified backup. Tested network limits in Booking Test only and verified the public request form.

- Applied and [verified unpaid hold limits](docs/production.md#december-23-sandbox-hold-verification) in Booking Test only. All fictional test holds rolled back.

- Prepared a [closed customer host and shared unpaid hold limits](docs/production.md#december-23-booking-host-preparation). Rehearsed the migration locally without changing either hosted database.

- Provisioned the [disabled online reservations ledger account](docs/production.md#december-23-ledger-account), verified sign-in denial and checked all existing application records.

- Applied the [six approved booking migrations](docs/production.md#december-23-employee-database-migration) together. Verified every existing application row and restored the updated backup. Checkout remains private.

- Included shared document functions in the private backup, blocked incomplete rehearsals and [verified the six booking migrations](docs/production.md#december-23-booking-rehearsal) on a fresh local restore.

- [Verified the missing-payment alert](docs/production.md#december-23-missing-payment-alert) with one Square Sandbox payment and restored the Sandbox webhook. No stay or advance was posted.

- [Updated the shared application](docs/production.md#december-23-application-release) after a verified backup. The private Sandbox and public request form passed payment-free checks. No employee database migration ran.

- Added a repeatable [local booking rehearsal](README.md#live-database-backup). Applied the missing-notice migration to Booking Test and [verified the alert](docs/production.md#december-23-booking-rehearsal) without a payment or live release.

- Added a read-only [live database backup](README.md#live-database-backup) with a local restore test. The first backup matched every row. Rewrote the [handoff](HANDOFF.md#start-here-december-23-2026) as an ordered list for Codex and Claude.

## 2026-12-22

- Recorded that the hosted staff app is [live with real records](docs/decisions.md#d-097--hosted-staff-app-is-live). Nothing there may be deleted or used for testing, and every hosted change needs a verified backup and the owner's approval first.
- Added the owner's [change and refund terms](docs/decisions.md#d-096--online-change-and-refund-terms) to online checkout. Customers agree to them before paying, see that tax is included and are asked to take a screenshot of their confirmation. Hid the spam-trap field, which showed as an empty box and blocked the booking if a customer filled it in. Not deployed yet.
- Fixed three gaps in [late and missing payment notices](docs/decisions.md#d-095--late-and-missing-payment-notices). A customer who paid just before the hold ended is no longer offered **Start over**. A very late notice goes to staff review instead of failing. Cleanup leaves a shift note when Square shows a payment that was never reported. Needs the [migration](supabase/migrations/20261222230500_unreported_online_payments.sql) before the app code. Not deployed or applied to any hosted database yet.
- Deployed [isolated staging](docs/production.md#current-staging-host) under a dedicated account on the existing server. Separated build and runtime settings, limited CPU and memory, and moved cleanup to a service timer. Restored the Apple Pay domain file and added it to [release checks](tests/private-booking.mjs). Verified the staff-only checkout, public form and previous release. Live payments and confirmation emails remain disabled.
- Reviewed [launch readiness](docs/production.md#december-22-launch-review). Restored missing routes and public settings in the [Docker image](Dockerfile), added isolated checks and updated Papa Parse to 5.7.2. Preserved SQL line endings across Windows checkouts. Verified CSV imports, a competing desk booking during an online hold and the restored payment audit. Staging received the CSV update. Live payments and emails stayed disabled.
- Added a [cancellation letter](README.md#cancellation-letter) that staff can print, download, email, text or share as a link after cancelling a reservation. It lists recorded payments and refunds and leaves out the staff reason. Needs the [cancellation letter migration](supabase/migrations/20261222230400_cancellation_letter.sql), applied to staging before the app code on December 22; see [current staging host](docs/production.md#current-staging-host). See [D-092](docs/decisions.md#d-092--cancellation-letter).
- Restricted [Sandbox checkout](docs/online-booking.md#private-sandbox-checkout) to signed-in employees. The old booking and return links redirect to the website request form. Verified the [private page and API](tests/private-booking.mjs), including rejection after sign-out. The [booking audit](tools/booking-audit.sql) now reports active holds and links due for cleanup or waiting for retry. Live payments and emails remain disabled.

- Published the [request-only website](https://gttruckparking.com/#reserve) on Netlify. Removed both checkout links and the weekly option. Verified the daily and monthly form, estimates and confirmation page at 375 and 1366 pixels without posting a request. Added a [prelaunch check](tests/public-request.mjs) and [deployment instructions](docs/online-booking.md#website-handoff).

- Verified six [Sandbox bookings on the staff screens](docs/production.md#sandbox-staff-verification) and a $1,170 Square count with zero difference. Added a [read-only browser check](tests/booking-staff.mjs) and a disposable database rehearsal for saving a close and rejecting duplicate counts.

- Added **Wire transfer** as a no-fee payment method in Record payment, split payments and backdated check-in, with its own line in Daily close and reports. Invoices now list it as a way to pay. Needs the [wire transfer migration](supabase/migrations/20261222230300_wire_transfer.sql), applied to staging before the app code on December 22; see [current staging host](docs/production.md#current-staging-host). See [D-088](docs/decisions.md#d-088--wire-transfers).
- Resolved the [Sandbox payment exceptions](docs/production.md#sandbox-payment-exceptions). Added [refund checks](docs/decisions.md#d-089--square-refund-review), checkout labels and order verification for missing links. Deployed to isolated booking Sandbox on staging. Live payments and confirmation emails remain disabled.
- Added a read-only [booking audit](tools/booking-audit.sql) and [expired link retries](docs/online-booking.md#closing-checks). Applied and verified in the [isolated booking Sandbox](docs/production.md#sandbox-cleanup-verification). The audit now flags missing review notes and unexpected postings.

- Added [Undo check-in](README.md#undo-check-in) for stays checked in by accident. A reservation goes back to Reserved with its payments. An unpaid walk-in is cancelled and its space reopens. Staff can undo on the same day, managers and admins later. Needs the [undo check-in migration](supabase/migrations/20261222230000_undo_checkin.sql), applied to staging with the app code on December 22; see [current staging host](docs/production.md#current-staging-host). See [D-086](docs/decisions.md#d-086--undo-check-in).
- Removed weekly stays from online booking at the owner's request ([D-085](docs/decisions.md#d-085--online-booking-without-weekly-stays)). Customers can book daily ($30) or monthly ($750). The form, server and database all refuse weekly.
- Opened Square Sandbox checkout on staging using a separate Supabase test project with fictional data and cleanup every minute. Access was later restricted to employees. See the [staging record](docs/production.md#current-staging-host). The first checks covered a paid booking, a hold expiring on its own and Start over. Later checks covered weekly and monthly payments, a declined card, duplicate and forged notices, a sold-out lot, desk conflicts and late notices. See the [handoff](HANDOFF.md).
- Added [Netlify steps](docs/online-booking.md#reserve-space-online-button-on-netlify) for putting a **Reserve space online** button on the public website once checkout is live, while keeping the request form and phone number.
- Production checkout no longer requires Postmark settings, so online payments can launch while [confirmation emails](docs/online-booking.md#confirmation-emails) are on hold. See [D-084](docs/decisions.md#d-084--checkout-without-email-settings).
- Fixed online checkout review findings. A payment made before its hold expired is confirmed even when Square's notification is delayed, if the space is still free. A second payment on a paid order goes to staff review once instead of being retried forever. Customers get clear messages for duplicate, changed and expired checkouts, and can continue or release an unpaid hold after leaving Square. Needs the [payment fix migration](supabase/migrations/20261222210000_online_payment_review_fixes.sql). See [D-083](docs/decisions.md#d-083--payment-review-fixes-and-hold-release).
- Verified the owner's iPhone Apple Pay test on the private Sandbox link. Square Sandbox shows it completed at 10:02 ET from a wallet card, and the test worker confirmed the fictional stay. No money moved.
- Put the Postmark [confirmation emails](docs/online-booking.md#confirmation-emails) on hold at the owner's request. Nothing is deployed or set up. The approved sender is reservations@gttruckparking.com. See [D-082](docs/decisions.md#d-082--booking-confirmation-emails).
- Online bookings now queue a [confirmation email](docs/online-booking.md#confirmation-emails) through Postmark once Square payment is verified. Sends are retried, recorded in team activity, and reported in shift notes if they fail. Needs the [email migration](supabase/migrations/20261222200000_booking_confirmation_emails.sql), a Postmark account and the sender domain's DNS records before use. See [D-082](docs/decisions.md#d-082--booking-confirmation-emails).
- Added a time-limited [iPhone wallet test](docs/online-booking.md#iphone-wallet-test) for Safari and Square Sandbox with fictional reservations. See [D-081](docs/decisions.md#d-081--iphone-wallet-test).
- Requested [Apple Pay](docs/online-booking.md#apple-pay) on Square checkout links and added [signed Sandbox delivery checks](docs/online-booking.md#verify-the-sandbox-connection) without enabling checkout. See [D-080](docs/decisions.md#d-080--sandbox-verification-and-apple-pay).
- Enabled [Square notification URL registration](docs/online-booking.md#register-the-notification-url) before signing key setup. Payment processing stays disabled until configured. See [D-079](docs/decisions.md#d-079--square-webhook-registration).

## 2026-12-21

- Added a [customer booking preview](README.md#online-reservations) and disabled-by-default Square checkout for daily, weekly and monthly parking. Includes automatic space holds, verified payment posting and staff review for exceptions. See [D-078](docs/decisions.md#d-078--online-reservations).
- [Split payments](README.md#card-processing-fee) now calculate the 5% processing fee only on receipts marked for it. Staff see the card amount and combined total before saving. See [D-077](docs/decisions.md#d-077--split-payment-card-fees).
- Replaced the $31 daily card quote with a single $30 daily rate. [Record payment](README.md#card-processing-fee) previews an optional 5% fee, shows the Square limit warning and itemizes the fee on invoices and receipts. See [D-076](docs/decisions.md#d-076--card-fee-at-payment).
- Added [Backdated check-in](README.md#backdated-check-in) for admins and managers to enter active stays that began before launch, including previous payments and monthly renewals. See [D-075](docs/decisions.md#d-075--backdated-check-in).
- Managers can now use [Backdated checkout](README.md#backdated-checkout) on eligible daily and fixed stays. The reason, charge review and confirmation are still required. See [D-074](docs/decisions.md#d-074--manager-backdated-checkout).

## 2026-12-20

- Added **Copy image** and **Download JPG** to [Invoices & receipts](README.md#invoices-and-receipts): copy an invoice, receipt or confirmation as one picture and paste it into a text, or save it as a JPG to attach. See [D-073](docs/decisions.md#d-073--invoice-as-an-image).
- Fixed the document image browser check, which failed at its last step unless `SHOT` named a screenshot file. It now takes the screenshot only when `SHOT` is set, like the other browser checks.

## 2026-12-19

- Added **Staying** to [Front desk](README.md#front-desk): everyone checked in right now, by space, with when each truck came in and is due out, due-out and overdue stays marked, and a count above the list. See [D-072](docs/decisions.md#d-072--staying-list).

## 2026-12-18

- Added [extra charges](README.md#extra-charges): staff can add a charge for any extra service a customer asks for, with a note of what it is for. It prints as its own line under the parking charge on invoices, receipts, confirmations and customer links, and the balance due includes it. Removing one needs a reason, keeps both entries and waits for a refund if it was paid. Needs the [extra charges migration](supabase/migrations/20261218233000_extra_charges.sql) before deploying. See [D-071](docs/decisions.md#d-071--extra-charges).
- Added a day choice to [Front desk](README.md#front-desk) **Arrivals** and **Departures**: step through days or type a date to see what is booked for a later day or what happened on an earlier one. **Today** keeps the current work queue. See [D-070](docs/decisions.md#d-070--front-desk-days).
- Added group leases: **Group reservation** for a company now offers **Fixed-term lease** with one full amount per space. See [D-068](docs/decisions.md#d-068--group-leases-and-group-documents).
- Added one invoice or confirmation for every space booked together, numbered like INV-G000041, with each space, its confirmation number and amount, and group totals. Open it with **Group invoice and link** or **Spaces** in [Invoices & receipts](README.md#invoices-and-receipts).
- Added customer document links for any customer: **Link** in Invoices & receipts creates a private 30-day link to the current invoice, receipt or confirmation, which opens without signing in. Staff can see when it was opened and turn it off. The [new migration](supabase/migrations/20261218201500_group_billing_links.sql) was applied to hosted staging by hand on December 18, ahead of the app code; see [current staging host](docs/production.md#current-staging-host). See [D-069](docs/decisions.md#d-069--customer-document-links).
- A reload in Invoices & receipts now keeps the all-spaces choice for a group.

- Fixed [report](README.md#performance-reports) percentages on refund days, kept date errors visible and added filtered PDFs for spaces and outstanding invoices. Browser checks now exercise exports and employee access on each push to main.
- Added [admin deletion of unused employee accounts](README.md#employee-access-and-activity) with confirmation, history protection and an access log.

- Fixed **Download PDF** on Reports in tabs left open during a deployment. The report generator now loads with the app, like customer documents. See [D-065](docs/decisions.md#d-065--customer-pdf-availability).

- Fixed invoice, receipt and confirmation previews in tabs left open during a deployment. The app loads the PDF tools when it opens.

- Added **Mark the rest empty** to inspections: after logging the vehicles you see, mark every unchecked space with no vehicle on record empty in one confirmed step. Checked-in and leased spaces still need a check each. The [new migration](supabase/migrations/20261218075730_inspection_mark_empty.sql) was applied to hosted staging by hand on December 18; see [current staging host](docs/production.md#current-staging-host). See [D-063](docs/decisions.md#d-063--marking-open-spaces-empty).

- Added **Download PDF** to Reports: a designed, printable performance report for the selected dates, built in the browser. Daily figures now include charges, receipts and expenses for ranges under 31 days; monthly figures and totals are unchanged. See [D-064](docs/decisions.md#d-064--performance-report-pdf).

- Added a five-minute warning with **Stay signed in** before automatic sign-out (hosted) or lock (desktop trial). A reload or a new sign-in on the same tab now reopens the page and panel that were open and any unfinished walk-in, reservation, new customer, vehicle, contact or expense. **Sign out** clears what was kept. See [D-062](docs/decisions.md#d-062--resuming-work-after-a-reload-or-sign-out).

- Added quick actions to the space summary on the map: check in, record payment, check out or set the price, and edit dates.

- Added one-click **Send** for invoices, receipts and confirmations in the fictional demo. It records the send in Team activity and delivers nothing. Hosted staging keeps email drafts until an email service is chosen. See [D-061](docs/decisions.md#d-061--one-click-email-in-the-demo).

- Fixed **Team → Activity** for **Everyone**, which failed with a database error because a blank employee was sent.

- Refined the [parking map](README.md#parking-map): status colors that stay distinct for color-blind viewers, separated spaces with clearer numbers, a faint background grid and a segmented occupancy bar. Leased and Monthly no longer share one color in the date view. See [D-060](docs/decisions.md#d-060--map-status-colors).

- Increased the employee inactivity timeout to 45 minutes in hosted staging and the desktop trial.

## 2026-12-17

- Restored active employee sign-in after a tab refresh in hosted staging and the desktop trial. See [D-058](docs/decisions.md#d-058--session-restore-on-refresh).

- Added [admin-only backdated checkout](README.md#backdated-checkout) with charge review and change history.

- Refined the [sign-in and loading screens](README.md#hosted-staff-app), aligned receipt and stay lists, matched hover colors to the app palette and added a skip link for keyboard users. Map spaces now keep their status color on hover. Every page asks search engines not to index it. Staging no longer reveals the [web server version](docs/production.md#current-staging-host). See [D-059](docs/decisions.md#d-059--interface-polish-and-search-exclusion).

- Activated [private staging](docs/production.md#current-staging-host) on the shared server with nginx, an automatically renewed certificate and a deploy script. The other site was unchanged. See [D-056](docs/decisions.md#d-056--staging-on-the-shared-host).

- Documented a [staff walkthrough](docs/staff-review.md) with fictional records on desktop and phone layouts.

- Added a [continuous fictional shift](README.md#fictional-shift-rehearsal) to automated checks and verified the ledger through a post-close refund and recount.

- Isolated fictional browser tests, expanded automated checks and rehearsed booking conflicts and recovery with the full migration sequence. See the [release review](docs/production.md#release-review).

- Restored admin-only MFA for hosted sign-in. Added direct [customer editing and profile history](README.md#customer-corrections) for all approved roles and an [isolated staging build](docs/production.md#isolated-staging-deployment).

- Extended [hosted two-step verification](README.md#hosted-staff-app) to managers and added tests for password-only access and mismatched authentication levels.

- Added [hosted administrator verification](README.md#hosted-staff-app), database session checks, production response headers, image handling and [offline recovery guidance](docs/production.md#access-and-recovery-checks). Added isolated security regression tests.

- Added a [release security checklist](docs/production.md#security-sign-off). Keep operational evidence and findings private.

- Simplified [staff and manager navigation](README.md#shift-navigation) with daily shortcuts, grouped tools and a compact More menu. Admin navigation and role permissions are unchanged.

- Rechecked the private migration queues and documented the [production rehearsal](docs/production.md), including clean build, access controls, booking concurrency and restore checks.

## 2026-12-16

- Verified [portable OneDrive backups](README.md#portable-onedrive-backups), including sync status and an isolated same-machine restore under fresh Windows protection.

- Verified [a full trial shift](README.md#trial-shift-rehearsal) with fictional accounts, including role checks, refunds, receipt reconciliation and persistence after restart.

- Added [private trial sign-in](README.md#private-trial-employee-access), one-time activation, password resets, session locking and employee attribution. Verified access changes with fictional accounts.

- Separated [trial financial reports](README.md#private-trial-financial-reports) from test transactions. Added reversible reporting decisions and closed-day checks.

- Verified [private trial recovery](README.md#private-trial-recovery) through a scheduled encrypted backup and a separate recovery instance.

- Split [opening balances](README.md#migration-readiness) into approved and unresolved debt and credits. Added folio details with discount records and links to identity and payment reviews.

- Moved the [parking map](README.md#parking-map) date picker and Live button beside Status and removed the seven-day strip and day shortcuts.

- Added [map dates and seven-day occupancy](README.md#parking-map) with read-only space details, daily arrivals and departures, historical placement and a [timeline migration](supabase/migrations/20261216170000_lot_timeline.sql).

- Added [Migration readiness](README.md#migration-readiness) with review queues, progress by area, validated folios and separate credit and payment totals.

- Added local [customer and payment reconciliation](docs/import.md#customers-and-historical-payments) with evidence for duplicate candidates, admin-confirmed links, manual payment matching and resumable decision history.

- Added the admin [Migration Center](README.md#migration-center) with a fictional walkthrough, local CSV checks, occupancy discrepancies and resumable JSON reviews.

- Added [24-hour checkout pricing](README.md#daily-checkout) with server-side confirmation and a mobile preview. Verified exact boundaries and a rolled-back checkout on staging.

- Added [Apply Discount](README.md#apply-discount) and reversal with per-invoice limits, change history and PDF totals. Applied the [migration](supabase/migrations/20261216153000_folio_discounts.sql) to staging and verified with a rolled-back test.

- Added [opening folio review](docs/import.md#reviewed-opening-folios) for agreed monthly amounts, partial payments and documented discounts.

- Added [approved date corrections](docs/import.md#applying-approved-dates) with source verification, a separate output directory and an audit record.

- Added a [private agreement review](docs/import.md#agreements-and-dates) for unpriced stays, monthly terms, conflicting departures and year changes. The review checks input fingerprints and leaves original exports unchanged.

- Added [opening balance checks](docs/import.md#opening-balances) with identity matching independent of space changes. Verified concurrent booking rejection and cold-copy recovery on local PostgreSQL using fictional data.

- Verified [hosted staging](README.md#hosted-staff-app) logins for staff, managers, admins and disabled employees. Disabled public signup and moved elevated implementations out of the public API schema.
- Added a [private migration review](docs/import.md) with export fingerprints, candidate links and receipt reconciliation. No historical records were imported.

## 2026-12-15

- Added [Team](README.md#employee-access-and-activity), manager permissions, access history and filtered employee activity. Apply the [team migration](supabase/migrations/20261216030429_team_permissions.sql) after performance reports.

- Added [performance reports](README.md#performance-reports) for monthly and space activity, checked-in and leased hours, current invoice aging and CSV downloads. Apply the [performance migration](supabase/migrations/20261216025518_performance_snapshot.sql) after maintenance and incidents.

- Added [maintenance and incident reports](README.md#maintenance-and-incidents), linked repairs, follow-up history and verified releases. Apply the [maintenance migration](supabase/migrations/20261216024528_maintenance_incidents.sql) after lot inspections.

- Added [lot walks and manual camera inspections](README.md#lot-inspections), temporary absences, photo evidence and issue history. Apply the [lot inspections migration](supabase/migrations/20261216023706_lot_inspections.sql) after the reservation folio.

- Added [reservation folios, outstanding balances and shared daily reconciliation](README.md#reservation-folio-and-daily-close). Apply the [folio migration](supabase/migrations/20261216021513_reservation_folio.sql) after reservation names.

- Separated the reservation contact and optional company name on stays and customer documents. Apply the [reservation names migration](supabase/migrations/20261215214028_reservation_names.sql) before hosted use.

- Added monthly renewals, anniversary deadlines, per-month invoices and fixed-term leases with logged early release. Apply the [monthly parking migration](supabase/migrations/20261215211908_monthly_parking.sql) before hosted use.

- Added manual no-shows with retained payments, waiting requests, duplicate warnings, shift notes and recent staff activity. Apply the [front desk migration](supabase/migrations/20261215210352_front_desk.sql) before hosted use.

- Expanded the desktop lot diagram into the side margins and enlarged map labels.

- Straightened the Entrance 2 lane, tightened map spacing and restored status symbols on spaces 105–112.

- Added GT Parking’s office email to invoices, receipts, confirmations and email and text drafts.

- Added the gate at Entrance 2, left of 105.

- Marked the gate above spaces 113 and 117 on the Entrance 1 lane.

- Drew the wall between 112 and 113–116, added Entrance 2 left of 105 and added shortcuts for both entrances.

- Added company balances, fleet history, billing addresses, driver authorization and group reservations with individual confirmations and invoices. Apply the [company accounts migration](supabase/migrations/20261215160133_customer_accounts.sql) before hosted use.

- Added a reservation calendar, editable stay details, separate customer and vehicle corrections and a per-stay change log. The reservation details migration is required for hosted use.

- Recorded the [development proposals](docs/roadmap.md) separately from approved requirements. Added local Next.js build types to TypeScript checks and excluded Supabase CLI temporary files from Git.

- Moved the reservation confirmation number into a labeled row on every invoice page.

- Corrected the GT Parking callback number to (864) 524-8244 on customer documents, email drafts and text messages.

- Added editable text drafts to Invoices & receipts with customer phone prefill, single-recipient validation and a copy option.

- Simplified invoices to show parking start, end and due dates without clock times.

- Added GT Parking invoice, receipt and confirmation previews from customer and stay records. Staff can print, download, prepare an email draft with the PDF attached or share from a phone. Tax treatment remains open.

- Added daily cash and Zelle pricing at $30, credit card pricing at $31, negotiated monthly charges and printable confirmations and receipts. The stay pricing migration preserves earlier agreed totals.

- Added Front desk with searchable arrivals, departures and overdue stays. Each row opens the existing stay and shows the space, vehicle and balance.

- Fixed same-day availability searches for blank, current and earlier arrival times. Past dates and expired departures still require correction.

## 2026-12-14

- Added Today in Availability for immediate walk-ins, with an editable departure and a separate scheduled arrival option.

- Added Availability to the navigation panel with date-based reservations. Assigned spaces show stay dates without new booking buttons.

- Added a status selector with counts and hid nonmatching spaces in both map and list views.

- Changed the label between the workshop and office to “Reserved parking area”.

- Labeled the mechanical workshop and marked the parking area between it and the office without changing inventory.

- Added seven area shortcuts, an expanded map, clearer driving lanes and centered zoom controls. Saved space positions are unchanged.

- Arranged spaces 117–130 in two rows of seven in front of the office.

- Kept the desktop header and sidebar together when scrolling long pages.
- Separated live occupancy from date-range reporting and placed departures beside cash activity on wide screens.

- Labeled the office, revised the map and navigation, and added keyboard and touch target checks.

- Expanded the README with the six map statuses, employee workflows, technology stack and rollout plan.
- Added the Next.js employee application, PostgreSQL migration, local fictional demo and workflow tests.
- Traced the approximate seven groups in the supplied sketch, including the entrance and building gap.
- Added a read-only CSV review and documented the [migration mapping](docs/import.md).
- Created the [knowledge base](README.md) and [maintenance decision](docs/decisions.md).
- Removed clock inputs for parking stays and availability. New bookings use date-based pricing and hold the space through the departure date. Customer documents display parking dates only.

- Added **Edit dates** for reservations and parked trucks, with availability checks and a preview of revised charges and balances.

- Added confirmation-number search across all stays. Staff can use the same CNF reference shown on customer documents.


### 2026-12-27 � Pending rollout

Added [closed stay cancellation](README.md#cancel-a-closed-stay) for managers and admins. The [database change](supabase/migrations/20261227010000_cancel_closed.sql) and staff release are live.
