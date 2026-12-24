# Online payment launch plan

**Status, December 23, 2026: steps [1](#step-1-result), [2](#step-2-result), [3](#step-3-result) and [4](#step-4-result) are done with owner approval. Online booking is open to customers** and linked from the website. Customer emails are off. See [pausing](#step-4-open) and the [daily checks](#step-4-result).

The owner asked for the quickest route, with remaining tests after launch ([D-103](decisions.md#d-103--launch-first-then-keep-testing)). The booking page is already designed and tested in the [Sandbox](online-booking.md#private-sandbox-checkout). This plan connects it to the real Square account and the staff database. It does not redesign it.

## What the owner approves

| Step | What happens | What customers see |
| --- | --- | --- |
| 1. Build | Finish the missing connections and test them on fictional data. | No change |
| 2. Install closed | Add a limited database login, install the booking service and turn on Square's payment notices. | No change |
| 3. First real booking | The owner books and pays $30, then refunds it. Only the owner can reach the page. | No change |
| 4. Open | Open the booking page and add the website button. | Online booking and payment |

Step 1 changes nothing live. Steps 2, 3 and 4 each need a yes.

## What was missing before step 1

- **Database access.** The [booking server](../app/book/api/service.ts) uses a Supabase key with full access to the database. On a public page, a break-in could expose every customer record. Give it a limited login instead, using the method already proven for the [receiver](receiver-installation.md#stage-2-result).
- **Payment notices.** The [closed proxy](../deploy/book.conf.template) refuses every signed notice, and its open setting would send them to the booking page. They must go to the [installed receiver](receiver-installation.md#stage-3-result). Only one program may record payments.
- **Pausing.** Closing the page today would also refuse notices for payments already under way. Closing it must stop new bookings only.
- **Service.** Nothing runs the live booking page or removes its expired payment links.

## Step 1. Build

1. Add a database login for the booking page. It may check availability, hold a space, attach or release a payment link, and expire old holds. It may not record a payment or read any table.
2. In live mode, use that login, refuse payment notices and stop requiring the notice signing key.
3. Add a booking service with its own system user, limits and the already stored Square credentials, on loopback port 3201. Run the expired link cleanup every minute.
4. Send signed notices to the receiver whether booking is open or closed. Add an owner-only setting for step 3.
5. Include the booking service and cleanup in the existing email alerts.
6. Run the booking, receiver and proxy tests, and rehearse the database change on a restored backup.

### Step 1 result

Built and tested on December 23. The live database was only read, for a backup. The server and Square were not used.

- **Database login.** The [install script](../deploy/booking/install.sql) adds a login that can run one function and read no table. That function refuses to record a payment or refund. The [undo script](../deploy/booking/uninstall.sql) removes it without touching a reservation.
- **Booking server.** Live mode reads its secrets from the service's encrypted files only. It refuses payment notices, so Square retries them.
- **Service.** The [service files](../deploy/booking/gt-booking.service) run the page under its own system user, with a cleanup every minute. The [release script](../deploy/booking/build.sh) leaves out the demo.
- **Notices.** The [proxy template](../deploy/book.conf.template) sends every notice to the receiver, whether booking is open or closed.
- **Pausing.** Creating the file `/etc/gt-booking/paused` stops new bookings at once, with no restart. Customers returning from Square still see their result.
- **Owner-only access.** A [private link](../deploy/book-owner.conf.example) opens the page on the owner's phone while customers stay out.
- **Alerts.** The existing email alert can also report a stopped page, database, or cleanup, or repeated Square refusals.
- **Tests.** The [live booking test](../tests/live-booking.mjs) covers checkout, a simulated payment through the receiver, pausing and cleanup. The [real Postgres test](../tests/postgres-booking.mjs) covers encrypted sign-in, 17 refused actions and four customers competing for one space. The install and undo scripts passed on a restored copy of a fresh backup, and every existing row matched. GitHub runs the [service](../tests/booking-service.sh) and [proxy](../tests/booking-host.sh) tests on Linux.

**Not tested:** the page with real Square credentials, a real payment link, Apple Pay, or the installed proxy.

## Step 2. Install closed

1. Take a verified backup, repeat the rehearsal on it, then add the login and set its password from a new stored value.
2. Update the installed receiver to the version that also checks the booking page.
3. Install the booking service and confirm that it can read availability. Create no hold.
4. Update the proxy and confirm that both other sites are unchanged.
5. Enable the existing Production subscription. Do not create another.
6. Confirm delivery with the next ordinary Square sale at this location. The receiver should log it as **unrelated** and leave the booking records alone. This needs no test charge.

**Undo.** Restore the proxy file, disable the subscription, stop the booking service and disable its login.

### Step 2 result

Installed on December 23 (03:53 to 04:03 UTC on December 24) with owner approval. Do not install it again.

- **Database.** A fresh backup passed its restore test and the rehearsal. The login was then added with the rehearsed script. It can run one function and read no table. No existing function changed. A second backup passed its restore test, and all 21 tables matched the first.
- **Booking page.** It runs commit 6d1ff26 on the server's private address. It read real availability at $30 a day and $750 for a month, and created no hold. It refused a payment notice, and cleanup refused a request without its secret. Pausing and resuming worked.
- **Cleanup and alerts.** The first six cleanup runs succeeded. The receiver was updated to the same commit, and its next scheduled alert check passed with the booking page included.
- **Proxy.** `/` and `/book` still redirect to the request form, and the booking API and private routes return 404. Through the public address, unsigned and wrongly signed notices were refused with 403. A signed notice for a made-up payment got 503, so Square would retry it. None was recorded.
- **Square.** The one existing Production subscription is enabled. Its address, events and signing key are unchanged.
- **Unchanged.** The staff app, its cleanup, the wallet worker, the other website and nginx kept running without a restart. The public addresses answer as before.

Delivery of a genuine Square notice was confirmed in [step 3](#step-3-result).

## Step 3. First real booking

This creates a real reservation in the staff database. [D-097](decisions.md#d-097--hosted-staff-app-is-live) bars test records there, so it needs the owner's specific approval. The records stay afterwards.

1. The owner books one day for their own vehicle on an iPhone and pays $30 with Apple Pay if it is offered, otherwise by card.
2. Confirm one reservation, one $30 advance, the right space and the confirmation page.
3. The owner refunds it in Square. Confirm that one staff note appears.
4. Staff record the refund and cancel the reservation in the normal way.

Square [keeps its processing fee](https://squareup.com/us/en/press/policy-and-pricing-updates) on a refund, so this costs a small amount.

**Stop if** the payment is not recorded once, for the right amount, on the right stay.

### Step 3 result

Completed on December 23 (04:12 to 04:46 UTC on December 24) with owner approval.

- **Ordinary sale.** The owner made a one-cent card sale in Square. Its notices arrived within seconds and were logged as **unrelated**. No booking, stay or payment was created.
- **Booking.** The owner booked one day through a private link on an iPhone and paid $30 with Apple Pay. The owner reported using Apple Pay. Square's payment record does not name the wallet.
- **Records.** Square sent several notices. The staff app has one reservation, one $30 advance and the right dates, on a space with no clash. The advance was recorded five seconds after payment.
- **Refund.** A full refund in Square left one shift note and changed nothing else.
- **Clearing up.** Staff recorded the refund against the original receipt, which brought the stay to zero, then cancelled the reservation. The space is free for those dates.
- **Backups.** One before the booking and one after the cancellation passed their restore tests.
- **Access.** The private link is removed. Visitors reach the request form.

**Not tested live:** an abandoned checkout, a monthly booking, Google Pay or a declined card. The Sandbox and fictional tests cover abandoned and monthly bookings.

**When a customer is refunded.** Issue the refund in Square. In the staff app open the stay, choose **Adjust** beside the payment, then **Record refund**. Choose **Cancel reservation** if the stay is off. Then mark the note done under **Front desk → Shift notes**. Recording a refund needs a manager or admin.

## Step 4. Open

1. Update the installed proxy file from the template, which now also serves the page's tab icon.
2. Check occupied, reserved, blocked and overdue spaces against the lot. Online booking can sell any open space. To keep some back, [block them](../README.md#block-a-space) in the staff app first.
3. Confirm the prices: **$30 per day and $750 for the first month**, tax included. Custom rates set at the desk do not change them.
4. Tell staff that bookings arrive as reservations, that problems appear as shift notes and that refunds are issued in Square.
5. Open the page, then add the [website button](online-booking.md#reserve-space-online-button-on-netlify). Keep the request form and phone number.
6. Compare Square with the staff app after the first few bookings and at the end of each day for the first week.

**To pause.** Create the pause file. New visitors go to the request form. Point the website there too if the pause will last. Leave the receiver, notices and cleanup running until every open payment link is settled. Square [retries a failed notice for up to 24 hours](https://developer.squareup.com/docs/webhooks/troubleshooting).

### Step 4 result

Opened on December 23 (04:54 UTC on December 24) with owner approval. The website link went live about three minutes later.

- **Before opening.** A backup passed its restore test. The owner was given the open space counts, late arrivals and prices, and approved $30 per day and $750 for the first month.
- **Booking page.** The proxy now admits everyone. Private routes, health and cleanup still return 404, and an unsigned notice is refused. The [page check](../tests/public-booking.mjs) passed on phone and desktop with real availability and nothing held.
- **Website.** **Reserve online** is in the header, hero, reservation section, phone bar and booking question on gttruckparking.com. The hero link to the request form now says **Request a spot**. The form, phone numbers and fleet page are unchanged. The [website check](../tests/public-request.mjs) follows the button to the booking page and submits nothing.
- **Unchanged.** The staff app, the other website and all services kept running without a restart. The scheduled alert check passed after opening.

**To undo.** Pause first with the pause file. To close fully, restore the closed proxy file. For the website, switch back to the earlier version in Netlify Activity. That version sends every button to the request form.

**Each day for the first week.** Check that the [nightly backup](../README.md#automatic-daily-backup) ran, compare Square with the staff app and read the shift notes. Extend stays for regular customers before their end date, because online customers can book any space that shows open.

## What can wait until after launch

- Confirmation emails. Until then the page asks customers to [take a screenshot](decisions.md#d-096--online-change-and-refund-terms).
- Matching Square payouts to the bank, after the first payout.
- Wallet checks on more phones, load tests and a full server restart test.
- A hosted recovery rehearsal and a [whole-server backup](decisions.md#d-100--square-secrets-on-the-server). The [automatic daily backup](../README.md#automatic-daily-backup) runs every night since December 24.

## What cannot wait

- The limited database login.
- A verified backup before each live change.
- One real payment and refund before the public can pay.
- A working way to pause without losing notices.

## Risks accepted by launching this way

- Customers get no email, so some will lose their confirmation number and call.
- The staff app, booking page, receiver and the other website share one server. An outage stops all of them.
- Early problems will be found with real customers. Staff must watch shift notes closely in the first week.
