# GT Truck Parking

On the combined payment branch, admins and managers can [record one payment for a combined invoice](docs/requirements.md#combined-payments) and review the allocation by truck before saving.

For one bill across several accounts, open the paying customer and choose [Combined invoice](docs/requirements.md#combined-invoices).

Under Customers, admins and managers can [merge duplicates or link an individual to a company](docs/requirements.md#customer-consolidation) in the staff app. Review the selected profiles and billing before confirming.

Admins can open Reports > Admin reports to [review contributions](docs/requirements.md#employee-contributions) by account and date, compare monthly trends and review collections, exceptions, stay outcomes, open assignments and returning customers.

GT Truck Parking is an internal web app for the team managing 130 truck parking spaces in Pompano Beach, Florida. Employees can use a phone or computer to find a space, check in a driver, record payments and close out the stay.

**The hosted staff app holds [real records](docs/decisions.md#d-097--hosted-staff-app-is-live). Never use it for tests.**

**Current stage: in use.** Employees use the [hosted staff app](#hosted-staff-app) for real records, and [online booking](#online-reservations) has taken real payments since December 23, 2026. `main` holds changes that are [not live yet](HANDOFF.md#start-here-december-23-2026). The local demo uses fictional records. [Opening balances](docs/import.md#opening-balances) and [historical agreements](docs/import.md#agreements-and-dates) are under private review. Staff can [apply approved date corrections](docs/import.md#applying-approved-dates) to a private copy. [Reviewed opening folios](docs/import.md#reviewed-opening-folios) separate agreed rates, payments and documented discounts. Local booking concurrency and recovery tests passed with fictional records.

## Online reservations

The [customer booking host and unpaid hold limits](docs/production.md#december-23-booking-host-preparation) are documented separately from checkout activation. The [employee database limits](docs/production.md#december-23-employee-hold-limits) match Booking Test. The [private Sandbox checkout](docs/production.md#december-23-network-limit-release) uses the same limits.

**Customers can [book and pay online](https://book.gttruckparking.com/book), and every booking there is real. Never use it for tests.** It [opened on December 23, 2026](docs/online-launch.md#step-4-result) and gttruckparking.com links to it. See [how to pause it](docs/online-launch.md#step-4-result). Customers can also send the [reservation request form](https://gttruckparking.com/#reserve), which staff confirm separately. Run [the public website check](docs/online-booking.md#reserve-space-online-button-on-netlify) after updates.

The old `/book` link on the staff app still sends customers to the request form. To test checkout, employees sign in to the [private Sandbox checkout](docs/online-booking.md#private-sandbox-checkout), which uses a separate database and test cards. Confirmation emails remain off.

The [December 22 launch review](docs/production.md#december-22-launch-review) tracks the remaining hosting, recovery, inventory, payment and policy decisions. The [release image check](tests/release-image.sh) runs in GitHub Actions with external networking disabled during testing.

Try **[Book and pay](https://app.gttruckparking.com/book/preview)** with fictional driver details and simulated payment. The preview never checks the real lot, reserves a space or charges a card.

Online rates are **[$40 daily](docs/decisions.md#d-119--online-daily-price) and $750 monthly**. Checkout adds [Florida sales tax](docs/decisions.md#d-118--online-prices-before-sales-tax) on top. Weekly stays were removed from online booking ([D-085](docs/decisions.md#d-085--online-booking-without-weekly-stays)). The checkout reserves an available, unblocked space for 15 minutes and requires full payment through Square. Square checkout offers card payment and requests Apple Pay on eligible devices at the same price. Online payments carry no extra manual card fee. A monthly booking covers the first month only. The [page design](docs/online-booking.md#page-design) puts phones first.

A customer who leaves Square without paying can continue to the same payment or start over, which releases their space. A payment made in time is confirmed even if Square's notification is delayed, and staff review any duplicate payment ([D-083](docs/decisions.md#d-083--payment-review-fixes-and-hold-release)).

In a new installation, real checkout stays off until it is configured. [Sandbox verification](docs/online-booking.md#verify-the-sandbox-connection) checks signed payment notifications while keeping the booking form closed. The [Square notification URL](docs/online-booking.md#register-the-notification-url) can be registered before configuring checkout. Follow the [Square sandbox and launch guide](docs/online-booking.md). Run `npm run test:book` for isolated checkout tests.

Automatic [confirmation emails](docs/online-booking.md#confirmation-emails) through Postmark are built but **on hold**. Customers get no email yet. They see their confirmation number on screen after paying.

New paid bookings appear under **Front desk → Activity** as **Reservation created** by **Online reservations**, and under **Arrivals** on their arrival day. An [email alert to the owner](docs/online-booking.md#new-booking-alerts) is built but **not live yet**.

Use the [closing checks](docs/online-booking.md#closing-checks) to reconcile confirmed bookings, investigate expired links and follow up on refunds. A refund alert leaves the reservation and ledger unchanged until staff review Square and the folio.

The [staff screen rehearsal](docs/online-booking.md#staff-screen-rehearsal) checks paid arrivals, folios, receipts and Daily close on desktop and phone without closing the test day. The [December 22 check](docs/production.md#sandbox-staff-verification) matched six Square advances totaling $1,170.

For an iPhone trial, use the temporary [Apple Pay Sandbox test](docs/online-booking.md#iphone-wallet-test) in Safari. It runs against a fictional lot only and requires a test invitation. The public preview still simulates payment.

## Monthly parking and leases

Open **Monthly & leases** to search agreements, see balances, review upcoming renewals and end dates, and find overdue payments. The seven-day view includes missed renewals. Closed agreements with balances still appear under **Unpaid**.

- **New monthly stay** checks availability from the start date through the day before the next anniversary. Enter the agreed amount. Each **Renew month** adds a separate invoice and extends the same stay. Review the rate, enter a reason if it changes and confirm the new dates. If a later reservation conflicts, the renewal fails without a charge. Nothing renews, collects payment or sends automatically.
- Monthly payments fall on the original start day each month. A January 31 start falls on February 28 or 29, then March 31. **Record payment** lets staff select the invoice. Record separate entries to pay multiple invoices. Open any period to print, download or share its invoice or receipt. The original invoice number stays the same and later invoices use suffixes such as -02. All share the confirmation number.
- **New lease** holds a numbered space through the last date for one agreed total. A purple **L** marks a current lease. No visits or arrival reminders are required. Any approved employee can choose **End lease early** with a reason. This releases the space immediately and preserves the agreed total and payments. There is no automatic prorating or refund.
- To lease several spaces to one company, use [Group reservation](#company-accounts) and choose **Fixed-term lease**. Each space becomes its own lease with one agreed total, and one group invoice covers them all.

Existing one-off monthly prices are preserved. Check the first month’s dates before renewal. Confirmed periods cannot be repriced in the original stay editor. Use the renewal form for future changes.

## Reservation names

Enter the person’s **Name** and, if applicable, **Company name**. An individual can include a company on one stay without creating a fleet account. Choose **Create a fleet account** only when the company needs shared billing and driver authorization. For an existing fleet, enter the booking contact and use the company already on file. A group reservation uses one contact for all spaces.

Invoices, receipts and confirmations show the person and company on separate lines. Search for either name to find stays. Use **Edit reservation** to change a booking contact or optional company and **Edit profile** for shared name corrections. Older fleet records keep their company name until staff add a contact.

## Company accounts

Open **Customers** and select **Companies** or **Add customer** and check **Company**. The profile combines balances across vehicles, lists unpriced stays separately and lets staff filter by vehicle or stay status. Add a billing address for customer documents. **Invoices & receipts** keeps charges separate for each stay unless you choose all group spaces.

Choose **Group reservation** for two or more spaces with the same dates and rate. Choose daily parking, a monthly agreement or a **Fixed-term lease** with one full lease amount per space, due in advance or at the end of the term. Review the per-space amount and total. Vehicle assignments can wait. If any space conflicts the entire booking fails. Open each resulting confirmation to manage that stay independently.

After saving, choose **Group invoice and link** for one invoice or confirmation covering every space. The same button appears under **Other group stays** on any stay in the group, and **Spaces** in **Invoices & receipts** switches between one space and all group spaces. A group document uses a number such as INV-G000041 or CNF-G000041, from the group’s first stay. It lists each space with its confirmation number and amount, then totals charges, discounts, payments and the balance for the group. Receipts stay per space. Record payments on each space; one payment across a group is not available yet. See [D-068](docs/decisions.md#d-068--group-leases-and-group-documents).

Before a company check-in, select an authorized driver or confirm a new one with the company. Any approved employee can authorize or revoke a driver after confirmation. Revocation keeps past check-in records intact. Existing contacts start without driver authorization.

## Rates and printing

Select the agreed rate when booking. Daily parking is $30 regardless of the expected payment method, unless staff agree a [custom daily rate](#custom-daily-rate). Count the calendar days between arrival and departure with a one-day minimum. Monday to Tuesday and Monday to Monday each cost one day. Monday to Wednesday costs two. Monthly stays start with one negotiated amount. Staff confirm each additional month. For a walk-in with no expected departure, choose **Set price later** and price the stay before checkout.

### Custom daily rate

When demand is high, choose **Daily · Custom rate** and enter the **Rate per day**. The form shows the days, rate and total before saving. For example, 3 days × $45.00 is $135.00. It is available for walk-ins, reservations, group bookings (one rate for every space), backdated check-ins and when setting a price later. Any approved employee can use it, and new bookings need no reason.

The stay keeps its own rate. Date changes, extra days at checkout and customer documents all use it. To change the rate on an existing stay, open **Edit reservation → Agreed rate**, choose **Daily · Custom rate** and give a reason. $30 stays the default and online booking is unchanged. See [D-099](docs/decisions.md#d-099--custom-daily-rate).

Live since [December 23, 2026](docs/production.md#december-23-custom-rate-release). Refresh the page if the option is missing.

### Card processing fee

Open **Record payment** when the customer decides how to pay. Cash, Zelle, **Wire transfer** and **Square · no fee / debit** leave the base price unchanged. Record a wire once the bank shows it arrived, and enter its confirmation number under **Reference or note**. **Credit card + 5% fee** previews a separate fee on the amount entered. For example, $30.00 plus $1.50 totals $31.50. Changing the method or amount clears confirmation.

For a **Split payment**, enter the amount before fees on each receipt. Select **Credit card + 5% fee** only on the applicable card receipt. For a $30 stay split evenly, $15 cash stays $15 and $15 on the card adds $0.75. The card receipt is $15.75, the combined total is $30.75 and the balance is zero. Each fee rounds to cents on its own receipt. Reversing cash leaves the card fee unchanged.

The employee payment screen records transactions manually. It does not charge a card or change Square settings. **The 5% rate exceeds [Square’s published surcharge limit](https://squareup.com/help/us/en/article/8596-set-up-and-manage-card-surcharges)** of 3% or the actual processing cost, whichever is lower. Square also excludes split payments from surcharges. Do not apply this fee as a Square surcharge. Use the no-fee choice for debit, prepaid or other ineligible payments.

Confirm the customer agreed and the actual receipt matches the total. The invoice shows the card processing fee separately. Daily close includes the full receipt once. For refunds and corrections, enter the gross amount reversed. The invoice fee decreases proportionally. Older $31 quotes stay unchanged. Review **Edit reservation** before switching a prior quote to the $30 daily rate.

## Shift navigation

Staff and managers open on the live parking map. A reload in the same tab returns to the page that was open (see [picking up where you left off](#picking-up-where-you-left-off)). On desktop, the first five links follow daily work. Use **Front desk** for arrivals, departures, who is staying and overdue stays, **Availability** to find a space for dates, **Payments** for collections and daily close, and **Customers** for profiles. Managers also have a direct **Dashboard** link.

| Expand | Pages |
| --- | --- |
| Bookings | Stays, Calendar, Monthly & leases |
| Lot work | Inspections, Maintenance |
| Office | Expenses and Reports for both roles, Dashboard for staff, Team for managers |

On phones and smaller tablets, use **Map**, **Front desk**, **Availability** or **More**. Press Escape to close More. With a keyboard, press Tab once on any page and choose **Skip to main content** to bypass the header and menu. Admins retain the full menu, including Settings and Migration Center. Navigation groups do not change [employee permissions](#employee-access-and-activity).

### Picking up where you left off

After a reload, or after signing back in on the same tab, GT Parking reopens the page and panel that were open. An unfinished walk-in, reservation, new customer, vehicle, contact or expense comes back with what was typed, marked **Restored what you entered earlier**. Choose **Start over** to clear it. Changes to an existing stay, payment or profile reopen at that stay or profile instead, because those forms check for other employees’ changes from the moment they open. A save that was still in progress reopens the stay or space rather than the form, so nothing is entered twice.

This is kept only in that browser tab for up to 12 hours. **Sign out** clears it, and a different employee signing in on the tab never sees it. See [D-062](docs/decisions.md#d-062--resuming-work-after-a-reload-or-sign-out).

### If the connection drops

GT Parking refreshes every 30 seconds. If it can’t reach the server, the screen and any open form stay as they are, and a notice shows when the lot was last updated. Other employees’ changes since then may be missing. The page keeps trying, and refreshes at once when the device is back online. Choose **Try again** to check sooner.

You stay signed in, but the 45-minute and 12-hour limits still apply. If a save gets no reply, look at the stay before saving again, because it may already be recorded. If the server refuses access, the lot closes as before. See [D-114](docs/decisions.md#d-114--keep-the-screen-through-a-lost-connection). **Not live yet.** Today the hosted app closes the screen or signs out instead, and unsaved payments and edits are lost.

### Automatic sign-out

Five minutes before an automatic sign-out or lock, a warning shows the time left. Choose **Stay signed in** to continue. The 12-hour limit on hosted sign-ins cannot be extended; choose **OK** and sign in again when it ends.

## Employee access and activity

In the hosted staff app, each person signs in with an individual Supabase Auth account. See [private trial employee access](#private-trial-employee-access) for the desktop version. Admins open **Team → Grant access** after inviting a user through Supabase Auth. Enter the user UUID once. For an existing employee, choose **Edit access**, set the role and enter a reason. Disabled accounts retain their history. An admin cannot change their own access.

For a duplicate or unused account, open **Team → Edit access → Delete employee**. Check the name and account identifier, enter a reason, select the confirmation checkbox and choose **Delete permanently**. This removes the employee and their login. Transactions and other linked work such as inspection checks prevent deletion. In that case set the role to **Disabled**. Admins can review deletions in **Team → Activity → Access**.

| Task | Staff | Manager | Admin |
| --- | --- | --- | --- |
| Manage stays, agreed rates with reasons, customers and drivers | Yes | Yes | Yes |
| Record payments and expenses, finalize daily close | Yes | Yes | Yes |
| Use Reports and export CSV | Yes | Yes | Yes |
| Inspect the lot and manage maintenance and incidents | Yes | Yes | Yes |
| Record refunds and corrections with reasons | No | Yes | Yes |
| [Undo a check-in](#undo-check-in) entered today | Yes | Yes | Yes |
| Undo a check-in entered on an earlier day | No | Yes | Yes |
| Review team activity | No | Yes | Yes |
| Record a [backdated check-in](#backdated-check-in) | No | Yes | Yes |
| Record a [backdated checkout](#backdated-checkout) | No | Yes | Yes |
| Edit the map layout, manage accounts and review access changes | No | No | Yes |

**Team → Activity** filters recorded actions by employee, category and Eastern date range. Choose a confirmation to review the full stay history. Admins can filter **Access** to review who changed an account, the previous and new role, and the reason. The front desk still has recent operational events for all approved staff. This activity history covers recorded business actions. It does not track screen views, attendance or session duration.

The database checks access on requests. Role changes refresh the workspace on its next data refresh. Disabling access in GT Parking leaves the underlying Auth account in place.

## Performance reports

Open **Reports** or choose **View reports** on the Dashboard. The default is this month through the latest refresh in Eastern time. Choose up to 36 calendar months.

- **Monthly** shows agreed parking charges beside net receipts, expenses and net cash. Select a utilization bar to see checked-in and leased capacity by day for ranges up to 31 days, or by month for longer ranges. Missing records count as zero. Verify data coverage before comparing periods.
- **By space** lists all 130 spaces. Sort by charges, receipts or occupancy. Select a space to see hours and related confirmations. Charges count once at the start of each priced period, including separate monthly renewals and a single amount for each fixed lease. Receipts include advances by transaction date. Adjustments reduce the original receipt’s space on the adjustment date.
- **Outstanding** always uses current balances across all dates. Filter by invoice age and open a stay to review or record payment. The difference between charges and receipts in a date range cannot tell you what customers owe.
- **Export CSV** downloads the selected table locally. Keep exports private. For the calculation rules, see [reporting decisions](docs/decisions.md#d-030--reporting-basis).
- **Download full PDF** covers the entire lot for the selected dates, including payment methods, occupancy and monthly figures. Open balances cover all dates. Payment percentages use positive payments only. Each method lists refunds and corrections separately from incoming payments and shows the net amount.
- **Download filtered PDF** on **By space** follows the space search and sort order. On **Outstanding**, it includes every invoice matching the age filter and the total due, even if the date range needs correction. Keep reports private. See [D-064](docs/decisions.md#d-064--performance-report-pdf).

## Maintenance and incidents

Open **Maintenance** to report an incident or start a repair. Staff can also choose **Report issue** from a numbered space or inspection, or **Report incident** from a stay. Linked inspections show the original observation and any photo. A report leaves the inspection, stay and bill unchanged.

- Record the date, location, title and description. For a gate, office, workshop or other shared location, choose **Common area**. Add the customer, urgency, employee, follow-up date or photo as needed. All approved employees can read reports and photos. Use fictional details and images in the demo.
- Use **Create linked repair** on an incident to track the work separately. Each report keeps a dated activity history with the employee, notes, status and assignment. Use **Awaiting check** when the work is ready to verify.
- Select **Block space** only for a free numbered space. Existing assignments and blocks are protected. To release a repair hold, open the repair from the map or Maintenance, choose **Resolved**, describe the work and confirm the repair check. Reopening a report does not automatically block a space.
- Review urgent, overdue and blocked work from the active list. Search resolved reports to reopen an issue with a new note.

## Lot inspections

Open **Inspections** and start or resume the shared round. Choose **Lot walk** or **Camera** for each check. Camera means an employee is reviewing footage manually. The app does not connect to cameras.

1. Check the space number and recorded plate, unit or trailer. Jump to another unchecked space if needed.
2. Choose what you see. **Temporarily away** keeps a checked-in truck’s place. Empty leased spaces are normal. For a vehicle in an unassigned, reserved or blocked space, choose **Vehicle present**. Flag the wrong vehicle or space, or choose **Needs review** if unsure.
3. Add a vehicle identifier, note or optional photo. **Save and next** records the employee and time. Refresh to pick up another employee’s progress. A changed assignment requires a fresh check.

   When most of the lot is empty, log only the vehicles you see, then choose **Mark the rest empty**. It lists the unchecked spaces with no vehicle on record (unassigned, reserved or blocked) and marks them empty together after you confirm. Checked-in and leased spaces still need a check each, so a missing truck always gets a look. If an assignment changed in the meantime, nothing is saved; refresh and try again. See [D-063](docs/decisions.md#d-063--marking-open-spaces-empty).
4. Finish after checking all spaces, or explain why some were skipped. Unresolved items carry over to **Review**. Record how each issue was resolved. **History** keeps the original observation and resolution.

Inspections never move a booking, change a charge, check out a truck or release a space. Use the regular stay workflow for corrections. Use fictional photos in the demo. Agree on photo access and retention before using real images.

## Migration Center

Admins can open **Migration Center** from the sidebar or Settings. Select **Try fictional data** to practice. For [physical occupancy review](docs/import.md#physical-occupancy), open a Parking Spots CSV or resume a saved JSON file. Compare all 130 spaces with a lot walk, cameras or both.

Open **Customers & duplicates** or **Payment matching** to start a [customer and receipt review](docs/import.md#customers-and-historical-payments). Select the supported CSVs together. Choose a primary record, verify each customer link and match individual receipts to a stay or reservation. Save both tabs in one private JSON file. Physical occupancy uses a separate review file.

The review runs in browser memory. Select **Save review file** to keep recorded checks before refreshing, signing out or changing devices. The downloaded file contains private details. Store it securely outside this repository. Reviewing a space never changes availability or creates a stay.

### Migration readiness

Under **Migration Center → Readiness**, choose **Try fictional data** or open the saved occupancy JSON, customer and payment JSON, and opening_folios.json from the same export set. The dashboard also reflects decisions recorded in the other tabs. Select a count to filter the queue. In **Reviewed opening balances**, select **Approved** or **Unresolved** to see the corresponding records. Open a folio from the queue or select its stay ID in the table to compare charges, discounts, recorded payments and matched receipts. [Readiness checks](docs/import.md#readiness-dashboard) explain what the totals cover.

## Apply Discount

Open a priced stay with an outstanding balance. Under **Reservation folio**, select **Apply Discount**. Choose the invoice for a monthly stay, enter the dollar amount and reason, review the new invoice balance and select **Confirm discount**. All approved employees can do this. For an error, expand **Discounts**, choose **Reverse discount** on the original entry and give a reason. Reversal restores the full discount to that invoice. To correct a partial amount, reverse and apply a new discount.

The agreed price and renewal rate stay intact. Charges in performance reports reflect discounts. Receipts, refunds and daily close reflect money collected. A zero balance settles the invoice without checking out the vehicle. Review the amount, employee, time and reason in **Change log**. Reissue a PDF after any adjustment.

## Extra charges

Use an extra charge when a customer asks for another service, such as a trailer wash or a jump start. Open a priced stay and, under **Reservation folio**, select **Add extra charge**. Enter what it is for, up to 100 characters, because this note prints on the invoice. Enter the amount, up to $10,000.00, and for a monthly stay choose the invoice it belongs to. Review the new invoice balance and select **Add charge**. All approved employees can do this. A stay with a pending price needs its agreed price first.

Each charge prints as its own line below the parking charge on the invoice, receipt, confirmation and customer link, with the date it was added. The invoice total and balance due include it, and one payment can cover parking and extra charges together. A group invoice lists each charge under its space.

To correct a mistake, expand **Extra charges**, choose **Remove charge** on that entry and give a reason. Both entries stay in the folio and the **Change log**. A paid charge can be removed only after the payment is refunded. Performance reports and company account balances count extra charges with the invoice they were added to. Reissue a PDF after any change. See [D-071](docs/decisions.md#d-071--extra-charges).

## Reservation folio and daily close

Open a stay by confirmation number. The folio shows the agreed charge, net receipts, balance and individual employee entries. **Record payment** accepts a partial amount. For a deposit, select **Advance toward parking**. An open stay with no agreed price accepts advances only. Staff must agree a price before checkout.

For a $90 stay, enter $30 Cash, choose **Split payment**, then enter $20 Zelle. Both receipts post together and leave $40 due. Changing the method leaves the agreement intact. Use **Edit reservation** with a reason to change the rate. For a planned extension, review the new total in **Edit dates** and select **Save dates**.

### Backdated check-in

For a vehicle already on the lot with no active stay in GT Parking, an admin or manager can open **Parking map → available space → Backdated check-in**. Search for the customer and vehicle first to avoid duplicates. Enter the original Eastern arrival date and time, then choose the rate.

- **Daily** includes started 24-hour periods since arrival and any longer quoted stay. A planned departure is optional. Review extra days at checkout.
- **Monthly** uses one agreed rate for every month through the current period. Check the next renewal date and the number of invoices. Future months still need **Renew month**.
- **Agreed total** uses the full quoted price for the stay.

Use **Add prior payment** for each amount already received before today. Choose the original payment date, method and monthly invoice where applicable. Split payments across invoices if necessary. These entries count in the original day's reports and may require a recount for that day. A date-only receipt displays noon Eastern. Record money received today through **Record payment** after check-in.

Enter a reason, check the balance and confirm. The new stay is active. The change log shows who entered it and when. If the space or vehicle conflicts with a previous stay, review the assignment before proceeding.

### Undo check-in

Open a stay checked in by accident and choose **Undo check-in**. Check the space, customer and check-in time, enter a reason and confirm.

- **From a reservation:** the stay returns to **Reserved** with its original arrival. The space, price, payments and confirmation number stay the same, and the driver can be checked in later.
- **Walk-in or backdated check-in:** there is no reservation to return to, so the stay is cancelled and the space reopens. If a payment is recorded, a manager must refund or correct it first. A waiting request closed by the walk-in stays closed; add it again if the driver is still waiting.

Any approved employee can undo a check-in on the Eastern day it was entered. After that, a manager or admin can. It is refused once the space, dates, price or reservation details have changed since check-in, or a month was renewed. Leases have no check-in to undo. The change log keeps both the check-in and the undo. See [D-086](docs/decisions.md#d-086--undo-check-in).

### Backdated checkout

**Admins and managers** can open an active, priced daily or fixed stay and choose **Backdated checkout**. Verify the truck's actual departure first. Enter the Eastern date and time and a reason. Review the extra days, price and balance, check the confirmation box, then select **Confirm backdated checkout**. Use normal checkout when the truck leaves now.

The departure must be after check-in and in the past. The original minimum and any already billed days remain in effect. The system adds only the extra 24-hour periods started by the actual departure. Payments and discounts are preserved. The space reopens and the change log separates the departure time from when the employee recorded it. A changed stay or new receipt requires a fresh review. Monthly agreements, leases and previously closed stays are excluded.

### Refunds and corrections

**Admins and managers** can choose **Adjust** beside a payment on the stay or in **Payments**. The receipt shows the customer, the amount **Paid**, anything already refunded or reversed and what is **Left to refund**, so there is no need to open the invoice.

Choose **Record refund** when money goes back to the customer, or **Reverse payment amount** when the payment was entered by mistake. The same amounts stay on screen. Type an amount or select **Use full amount**, then give a reason. The app stops an amount above what is left on that receipt.

If the stay has more than one payment, the receipt says so. Adjust each one separately. These entries never move money.

Live since [December 24, 2026](docs/production.md#december-24-refund-amounts-release). Refresh the page if the amounts are missing. See [D-113](docs/decisions.md#d-113--show-the-paid-amount-when-refunding).

### Third-party site payments

Another company lists the lot on its site, takes the driver's payment there and pays GT Parking later. In **Record payment**, choose **Third-party site** and enter the full price the driver paid. Put the site's booking number under **Reference or note**. Do not collect the money again. It also works in a split payment and on a backdated check-in.

- The payment counts in receipts, reports and net cash on the day it is recorded, not the day the site pays. They have their own **Third-party site** line.
- **Daily close** shows the amount but does not ask for a count. A site payment logged after the close needs no recount.
- The app does not track the site's payouts. Compare them with the **Third-party site** total for the same dates. If the site keeps a share, record that under **Expenses**.
- If a site payment was logged under another method, a manager can correct it with a reason, then record it again as **Third-party site**.

Live since [December 24, 2026](docs/production.md#december-24-third-party-site-release). Refresh the page if the option is missing. See [D-112](docs/decisions.md#d-112--third-party-site-payments).

### Daily checkout

The folio shows when the billed window ends. For daily parking, each started 24-hour period from actual check-in costs one day at the agreed rate. Exactly 24 hours uses one day. A stay of 24 hours and one second uses two. Days already billed count toward coverage, including extensions. Moving spaces does not restart the clock.

At **Check out**, review the additional days, amount and resulting balance. Check the box to confirm and complete checkout. The app records the new price and billable days in the change log. Collect any unpaid balance separately. Monthly terms, leases and stays without a daily rate are excluded.

- **Payments → Outstanding** includes unpaid invoices after checkout. Filter monthly charges or overdue balances, select a customer for a printable statement, or open a text or email draft for review. Check filters before printing. Unpriced stays are excluded from totals.
- **Payments → Daily close** covers all employees on one Eastern calendar day. Compare each employee’s receipts against actual Cash, Zelle, Wire transfer and Square collections, net of refunds and corrections. Leave out opening cash and expenses. [Third-party site payments](#third-party-site-payments) are shown but not counted. Explain any difference. Later entries require a recount and retain the prior count.
- The app records money received externally. It never initiates a charge or sends a reminder automatically.

## Finding a reservation

Use the search box on **Parking map**, **Front desk** or **Stays**. Enter the confirmation number shown on the stay or customer document, such as `CNF-000123`. You can also enter `cnf 123` or all six digits (`000123`). Short numbers without a prefix still work for spaces.

Select the matching stay to open it. Confirmation lookups include future, active, closed and cancelled stays even on Front desk. The number stays the same when dates or spaces change.

## Calendar

Open **Calendar** to see the next 3, 7 or 14 days across all 130 spaces. Choose the start date, find a space by number or filter the list. Daily free counts refer to the whole lot. A parked truck with no departure or an overdue departure keeps its space.

Select a booking bar to open the stay. To book, select an open day, then a later open day in the same row or edit the departure date above the grid. Choose **Reserve** or, for today, **Walk-in**. The entire range must be available. On phones, swipe the grid horizontally. With a keyboard, use the arrow keys between cells and Enter to select.

## Changing a reservation

Open **Stays**, choose a reservation and select **Edit dates**. Change arrival, departure or both. Review availability, charges, payments and the new balance, then choose **Save dates**. **Back to stay** discards the draft. Reopen **Invoices & receipts** to prepare a revised confirmation.

For a parked truck, change only the departure date. Closed and cancelled stays keep their history. Daily stays use their own agreed daily rate. Monthly and fixed quotes keep the agreed total. If the revised price falls below net payments, review the payments before shortening the stay.

Choose **Edit reservation** to select the correct customer and vehicle, update notes or payment terms, or change the rate. Every employee with access can change the agreed rate with a reason. Check the new balance. Reassigning a stay also reassigns its existing payment history. Use **Customers → Edit profile** or **Edit vehicle** for corrections that should appear on all linked stays.

## Change log

Open a stay, including a closed or cancelled one, and choose **Change log**. The newest changes appear first. Each entry includes the employee, Eastern timestamp, action and recorded changes. Rate changes include a reason. Payments, refunds and corrections show the amount, method and receipt reference. The log is for staff only.

Historical entries use the records available before detailed logging. These may use the employee's current name and the next saved snapshot or current stay to show the result. The app cannot reconstruct activity that was never recorded.

## Invoices and receipts

Every invoice page lists the reservation **Confirmation number** directly below the **Invoice number**. Use the CNF code to look up the stay.

GT Parking’s office number is **(864) 524-8244**. The office email is **gt.businessgroupfl@gmail.com**. Customer documents and message drafts include both contact options.

1. Open **Customers**, select a customer and choose **Invoices & receipts**. You can also open this panel from a saved stay.
2. Check the parking stay, then preview the invoice, receipt or confirmation. Unpriced stays have a confirmation only. Receipts require a transaction. A cancelled reservation has a [cancellation letter](#cancellation-letter) instead.
3. Verify the recipient. **Create email draft** downloads an unsent email file with the PDF attached. Open it in a compatible mail client and review before sending. If it opens read-only, use **Download PDF** and attach the file manually. Editing this recipient leaves the customer record unchanged.

   In the fictional demo, **Send confirmation** (or **Send invoice** or **Send receipt**) sends the selected PDF in one step. The demo delivers nothing. It shows who it would go to and when, and lists the send as **Document emailed** in **Team → Activity**. The hosted app and the desktop trial keep **Create email draft** until an email service is connected. See [D-061](docs/decisions.md#d-061--one-click-email-in-the-demo).
4. Choose **Text** to review the customer's phone number and edit the summary. Use **Open Messages** and send from your messaging app. Use **Copy message** if the device does not prefill the text. Changes to the number apply only to the draft.
5. To text the full file, choose **Share PDF**, select Messages and verify the recipient there. Devices without file sharing download the PDF for manual attachment. **Print** opens a printable copy.

   To send a picture instead, choose **Copy image**, then paste it into a text or email to the customer. Every page comes out as one image, the same as the PDF. **Download JPG** saves the same picture as a file to attach. If the browser cannot copy images, it says so; use **Download JPG**. See [D-073](docs/decisions.md#d-073--invoice-as-an-image).
6. To send a web page instead of a file, choose **Link**, then **Create link**. Any customer, individual or company, can open it on a phone or computer without signing in, and view, download or print the current version of that invoice, receipt or confirmation. Use **Copy link**, **Text link** or **Email link**. The full link appears only once, so create another if it is lost. Each link works for 30 days. The panel lists the links for the selected document with who created them, whether and when they were opened and **Turn off…** to stop one immediately. Creating and turning off links appear in the stay’s change log and **Team → Activity**. Links need the hosted app and are not offered in the desktop trial. See [D-069](docs/decisions.md#d-069--customer-document-links).

The browser loads customer PDF tools with the app so an open tab can prepare documents across a deployment. Invoices, confirmations and receipts show parking and payment due dates without times. Payment history keeps transaction timestamps. Each document uses a stable reference based on the stay number. Regenerating it shows the current balance and issue date. Keep a copy of any issued PDF for your records. Files contain customer information and must stay out of the repository.

### Cancellation letter

Open a cancelled reservation and choose **Cancellation letter**. The button appears as soon as you save **Cancel reservation**, and stays available later from the stay or the customer's documents. Print it, download it, or send it by **Email**, **Text** or **Link** like an invoice.

The letter gives the confirmation number, space, planned dates, cancellation date and payments. It never shows the reason staff entered. If money is still on record, the panel warns you and the letter asks the customer to contact the office. It doesn't promise a refund. Record any refund first so the letter shows it. A link already sent updates by itself. Invoice, receipt and confirmation links stop working once a reservation is cancelled. Each space in a group gets its own letter. No-shows and undone walk-ins don't get one. See [D-092](docs/decisions.md#d-092--cancellation-letter).

**Pending tax review.** Documents show the agreed total without a tax breakdown. Confirm how Florida sales tax and county surtax apply to the quoted rates and to [extra charges](#extra-charges) before issuing live invoices.

## Front desk

See the [staff usability review](docs/staff-review.md) for proposed improvements.

Open **Front desk** to work through the day in Eastern time. Search by confirmation number, space, name, phone or plate. Select a row to open the stay for check-in, payment, extension or checkout.

- **Arrivals** lets staff mark a reservation as a no-show from its arrival date onward. Enter a reason and confirm the release. The space becomes available for the released dates. Recorded payments stay on file and no automatic refund occurs. Look up the original confirmation for payment details and the change log.
- **Waiting list** holds requests in the order received. Enter a name, phone and requested dates, with an optional truck plate and notes. Choose **Check availability** to carry the request into booking. Review dates and customer matches first. A request holds no space and closes only on a successful booking or manual removal.
- **Shift notes** keeps internal handover notes open until a teammate confirms completion. Keep sensitive details out of shared notes.
- **Activity** shows the latest 75 employee actions with Eastern timestamps. Select a confirmation to open the stay.

Duplicate warnings flag matching phones, truck plates, waiting requests and overlapping stays. Review matches before saving. The booking form can reuse an existing customer or vehicle. Multiple trucks from one company remain possible.

- **Arrivals** shows reservations due today and flags earlier arrivals still awaiting check-in.
- **Departures** shows parked trucks due out today.
- **Staying** lists every truck checked in right now, by space number. Each row shows when it came in and when it is due out, marks **Due out today** and **Overdue**, and shows the balance. The line above the list counts them and follows the search. Leases are not listed because they hold a space without a check-in; see the map or **Monthly & leases**. See [D-072](docs/decisions.md#d-072--staying-list).
- **Overdue** shows trucks still parked after their departure date. They keep their spaces until checkout. Open-ended stays remain under **Stays**.

To see **Arrivals** or **Departures** for another day, use the date box above the list, or the arrows to step one day at a time. A later day lists every stay booked to arrive or leave that day. An earlier day lists who arrived or left, with times, plus reservations that never arrived and trucks that stayed past that departure date. Leases are not listed. **Today** returns to the day’s work queue. The chosen day stays while you open and close a stay. **Staying** and **Overdue** always show now. See [D-070](docs/decisions.md#d-070--front-desk-days).

Use **Find a space** to open Availability for a new customer.

## Availability

Open **Availability** below **Parking map**. Use Eastern calendar dates.

- Choose **Today** for a walk-in. Departure defaults to today. Select a later date and choose **Find spaces** for a longer stay.
- Choose **Scheduled arrival** for a reservation starting today or later. Enter the arrival and departure dates and choose **Find spaces**.

A Monday to Tuesday booking holds the space through Tuesday unless staff check out the truck earlier. If it remains parked Wednesday, it is overdue and still occupies the space.

Results do not hold a space. The database checks for conflicts when saving.

The live map shows existing assignments with their dates. Use Availability to book a different time on an assigned space. Overdue and open-ended stays stay out of the results until staff update them.

## Parking map

**Live** opens the map with current assignments and payment colors. Choose a date beside **Status** for a read-only view of that Eastern calendar day. Selecting today includes earlier activity and scheduled arrivals. Select **Live** to resume updates.

The daily percentage counts distinct spaces used or committed at any point that day, divided by 130. Two stays using one space count once. A move can use two spaces on the same day. Select a space for a read-only list of its stays and current account balances. Conflicting time windows are flagged. Arrival and departure counts exclude leases.

Historical views rely on recorded check-ins, checkouts, moves, lease periods and blocks. Unrecorded spaces are unknown. Projections include confirmed reservations, continuing stays and leases, exclude cancellations and no-shows, and hold date-only stays through their departure day. Open-ended and already overdue active stays remain held pending checkout. The next unconfirmed monthly period is marked uncertain and excluded from the percentage. Current blocks are assumed to continue. Use **Availability** to verify an entire booking window.

The workshop is where mechanical work takes place. The dashed **Reserved parking area** between the workshop and office is a visual reference and does not change the 130 numbered spaces.

Use **Status** or select a category in **Lot overview** to show only matching spaces on the map and list. Choose **All spaces** to restore all 130 markers. The overview counts always describe the entire lot.

Use **Jump to area** to go directly to a numbered row, either entrance or the office. **Expand map** gives the lot more screen space. Press Escape or use the same control to return.

The map follows the lot’s approximate layout, with Entrance 1 beside spaces 113–116 and Entrance 2 left of space 105. Both entrances have gates. The straight lane from Entrance 2 follows the left edge up to the top bend. The map uses wider center stalls and taller bottom stalls to reduce unused space. The Entrance 1 gate sits above spaces 113 and 117. A wall separates space 112 from spaces 113–116. The office is in the lower right. Two rows face the office, with 117–123 nearest the building and 124–130 below, each numbered left to right. Select a space to see who is parked there or start a booking. For a parked truck or a reservation due today, the space summary also offers its main actions: **Check in**, **Record payment**, **Check out** (or **Set agreed price**) and **Edit dates**. Open the stay for everything else. On wide screens the map fills the available panel with larger labels while keeping all rows visible. Use **Fit** for the whole lot or **List** for larger touch targets. Administrators can reposition markers without changing space numbers or rental history.

| Map status | What it means |
| --- | --- |
| Available | The space has no active stay, reservation or block. |
| Reserved | A booking is on file and no vehicle is currently checked in. |
| Paid | The vehicle is parked and the agreed amount is covered. |
| Due at exit | The vehicle is parked with payment due at departure or a price still to be set. |
| Outstanding | An advance balance remains unpaid or a balance is still due after the expected departure. |
| Blocked | Staff have taken the space out of service and recorded a reason. |

Each status also has a symbol, shown on the space and in **Lot overview**, so spaces can be told apart without relying on color.

A truck stays on the map until an employee checks it out, even after its departure date.

### Block a space

Block a space to keep it from staff bookings and [online customers](#online-reservations).

1. Open the space on the map and choose **Block space**.
2. Enter a reason and choose **Block space** again.
3. To use it again, open the space and choose **Reopen space**.

You can block a space that is reserved for a later day. The reservation stays, and the app shows its arrival date. **Reopen the space before that day**, or the driver cannot be checked in.

**Not live yet.** The hosted app still refuses to block a space that has any later reservation, and it does not check whether a customer is paying for the space online. Before blocking there, make sure no online payment is under way. The update waits for the owner's approval ([D-107](docs/decisions.md#d-107--block-spaces-reserved-later)).

A parked truck, a stay due today or a late arrival must be moved or cancelled first. If a customer is paying for the space online, try again in 15 minutes. Run `node tests/block-open.mjs` for the rules and `node tests/block-phone.mjs` on a fresh demo for the phone and desktop screens.

## Customer corrections

From **Customers**, choose **Edit** beside a name. From a stay, choose **Edit customer**. Staff, managers and admins can correct the shared name, phone, email, billing address, notes and account type. Use **Edit reservation** for a person named on just one company booking.

Choose **Save changes**, then **Change log** on the profile to review the employee, Eastern time and original and corrected values. The linked stay logs also show corrections. Reopen the profile if another employee saved first.

## Employee workflows

- **Customers and vehicles.** Search by confirmation number, space, name, phone or plate. Reuse contacts and vehicles for returning customers and companies.
- **Reservations and stays.** Book a numbered space, check in a walk-in without a fixed departure, extend a stay or move a vehicle while keeping its payment history.
- **Payments and expenses.** Record cash, Zelle, wire transfer, manual Square and third-party site receipts against a stay. Track partial payments, balances, expenses and receipts. Admins and managers can record refunds and corrections with a reason.
- **Reporting.** Review occupancy, departures and receipts by payment method. Net cash is recorded receipts after adjustments less recorded expenses. Unpaid balances are shown separately.

## Technology and roadmap

The [proposed roadmap](docs/roadmap.md) lists possible improvements and questions for review. The [requirements](docs/requirements.md) describe the agreed workflows.

The app uses Next.js, React and TypeScript. Supabase provides PostgreSQL and employee authentication for hosted use. The local demo runs PostgreSQL through PGlite.

1. **Pilot with staff.** Confirm marker positions on site and test booking conflicts and role permissions with separate employee accounts.
2. **Prepare for daily use.** Reconcile the [legacy exports](docs/import.md), rehearse the migration and verify balances before importing approved records.
3. **Online booking.** [Open since December 23, 2026](docs/online-launch.md#step-4-result). Continue the [remaining work](docs/online-launch.md#what-can-wait-until-after-launch). Review reminders and gate access separately.

## Private trial employee access

Open **GT Parking Trial** from the configured Windows profile. On first use, the designated administrator must set a private password of 15–128 characters. Complete this before sharing the workstation. Anyone with access to that Windows profile can complete initial setup. Keep the password in a password manager. A second trusted admin can help with recovery.

- In **Team → Grant access**, enter an individual email, name, role and reason. Give the employee the single-use code privately. They choose **Activate account** and set their own password within 30 minutes. No email is sent.
- **Team → Edit access → Reset password** replaces the password with a fresh activation code. A reset or role change ends that employee’s sessions. Disable access to preserve activity without allowing sign-in.
- Refreshing the same tab restores an active trial session. Choose **Lock** before handing over the workstation. The trial warns five minutes before it locks after 45 minutes of inactivity; unfinished new records come back after signing in again on the same tab. Reopen the desktop shortcut when the Windows launch session expires.
- Admins and managers can filter **Team → Activity** by employee. Only admins see access changes. History-only names cannot sign in. Older transactions keep their original attribution.

The local runner embeds [trial authentication](tools/trial-auth.cjs) behind the Windows launcher and uses the [same roles](#employee-access-and-activity) as staging. Accounts are local to the encrypted snapshot. After [recovery](#private-trial-recovery), verify access again because older backups may predate setup or include previously active employees. Workstation administrators and anyone who controls the Windows files remain trusted. The original demo is separate and has no employee lock.

## Private trial financial reports

In the private trial, open **Reports → Real transactions only → Manage**. Search by confirmation, name, space or expense. An admin can choose **Exclude as test** and confirm. To undo it, choose **Test**, then **Include in reports**. New stays and expenses count automatically, even for an existing customer. Mark practice entries before closing the day. A stay with a receipt on a closed day cannot be reclassified.

The trial keeps the original records available for operations and individual folios. The reporting rule follows each stay, including all installments, deposits, discounts, refunds and corrections. It applies to financial totals, payment history, daily close, outstanding balances and [report exports](#performance-reports). Operational map assignments still include test spaces. A period's charges reflect stays starting in range. Receipts use payment dates. Outstanding invoices span all dates.

The local trial server uses [trial reporting](tools/trial-reporting.cjs) with a private initial set of test stay IDs. Subsequent decisions are appended separately inside the encrypted trial database. Keep that initial set with the local trial and recovery software. Never copy private IDs to the public project. The standalone demo and hosted staging have no trial exclusions. Run **node tests/trial-reporting.mjs** against fictional data to check classifications and closing.

## Fictional shift rehearsal

Run **npm run test:shift** after installing dependencies. This compiles the reporting and Front desk list code into an ignored directory, checks the Front desk lists against fixed fictional stays and runs one business day against a new in-memory database. It uses simulated employee sessions, synthetic payments and an accelerated stay. It requires no server, credentials, customer exports or external payment services.

The [December 17 rehearsal](docs/production.md#fictional-shift-results) covers handover, check-in, a 130-space inspection, the initial close and a refund followed by a recount. This supplements the [browser tests](#fictional-browser-tests).

## Trial shift rehearsal

Use a separate trial folder, encrypted fictional database and unused loopback port. Match the initial report exclusions to the fictional stays already present. Verify new confirmations are included before counting receipts. Never close a real day for practice.

The December 16 rehearsal used individual [employee accounts](#private-trial-employee-access). Staff reserved a space, collected a deposit, checked in the driver and took the balance. A manager refunded part of the cash and staff collected the difference by card. After checkout, a card walk-in reused the space. Staff also recorded a no-show and a separate expense.

[Daily close](#private-trial-financial-reports) matched $15 cash, $10 Zelle and $36 Square. The $6 expense stayed separate. An unexplained shortage and duplicate close were rejected. The saved count and disabled access persisted after restart. A manager found the stay by confirmation and downloaded a PDF at phone width. This exercise used simulated receipts and did not test external payment settlement.

## Private trial recovery

On the configured Windows workstation, open **GT Parking Backups**. Choose **B** to back up now, **H** for history, **V** to verify a backup or **R** to recover a separate copy. Choose the backup number and confirm the recovery. Open **Open recovery copy.cmd** in the new folder. Check the recovery banner, customer details, confirmations and latest payments before considering a switch. Use **GT Parking Trial** for normal entries. Changes do not sync between copies.

The local task runs daily at 8 PM workstation time and at Windows sign-in. It verifies each snapshot by opening the encrypted copy in memory. Check history after missed runs and monitor free disk space. No automated pruning is enabled. Recovery requires the original Windows profile and the backup folder with its protected key. For loss of the Windows profile, see [portable backups](#portable-onedrive-backups). This workstation setup is separate from the disposable demo and hosted staging. See [the recovery decision](docs/decisions.md#d-045--trial-recovery).

## Local demo

Start the [isolated browser test server](#fictional-browser-tests) first. Run `node tests/contracts.mjs` on a fresh fictional demo to verify the monthly and lease workflow. Run `node tests/desk.mjs` on the fictional demo to exercise handover notes, duplicate warnings, booking from a waiting request, no-show history and activity. Run `node tests/accounts.mjs` on a fresh fictional demo to check company setup, multi-space reservations and mobile check-in. Run `node tests/calendar.mjs` against the fictional demo to exercise range selection, editing, profile corrections and reservation history. It cancels the test booking at the end.

Use Node 24, npm and a fresh checkout. Run `npm ci` then `npm test`. Copy .env.example to .env.local and set NEXT_PUBLIC_DEMO=true with both Supabase values empty. Run `npm run dev -- -H 127.0.0.1 -p 3001` and open http://127.0.0.1:3001.

### Fictional browser tests

Use a disposable checkout with dependencies installed and no private configuration. Run `npm run qa:demo` in a separate terminal. The browser tests check for the fictional server marker on loopback port 3197 before launching. They can reserve spaces, collect payments and close a day. Restart the test server between suites for a fresh lot. Never run `tests/staging.mjs` against the [live staff app](docs/decisions.md#d-097--hosted-staff-app-is-live).

Run `node tests/phone.mjs` with Edge installed on a fresh demo. Run `node tests/concurrency.mjs` to race two browser sessions for one space and check both display the same reservation within the refresh window. These tests use one fictional operator and an embedded database. To repeat with separate staff accounts, use a separate test project, never the [live staff app](docs/decisions.md#d-097--hosted-staff-app-is-live).

Run `node tests/connection.mjs` with `npm run qa:demo` and `npm run qa:hosted` running to check [lost connections](#if-the-connection-drops) at phone and desktop widths.

Run `node tests/prior-walk.mjs` on a fresh demo for a backdated check-in, draft recovery and a prior payment on a phone.

Run `node tests/undo-phone.mjs` on a fresh demo for [undoing a check-in](#undo-check-in) on a phone, including a paid walk-in. Roles and database rules are covered by `npm test`.

Run `node tests/adjust-phone.mjs` on a fresh demo for [refund and correction amounts](#refunds-and-corrections), including the limit, the full amount button, the keyboard and the phone layout.

Run `node tests/document-image.mjs` on a fresh demo for **Copy image** and **Download JPG** on customer documents, including the keyboard and the phone layout. Run `node tests/extra-charges.mjs` on a fresh demo for the payment method switch, itemized card fee and extra charges on a stay, the invoice PDF, removal rules, a customer link and a group invoice. Run `node tests/desk-dates.mjs` on a fresh demo for Front desk arrivals and departures on other days. Run `node tests/desk-staying.mjs` on a fresh demo for the Front desk **Staying** list, including search, the keyboard and the phone layout. Run `node tests/group-links.mjs` on a fresh demo for a company group lease, the group invoice and customer links, including the customer page on a phone, a reload and turning a link off. Run `node tests/inspection-report.mjs` on a fresh demo for marking the rest of an inspection empty and the performance report PDF, including a download after a simulated deployment. Run `node tests/resume.mjs` on a fresh demo for space quick actions and reopening pages and unfinished walk-ins after a reload. For the sign-out warning, also run `npm run qa:hosted` in another terminal, then `node tests/session.mjs`. That server runs hosted mode against a Supabase address that does not exist; the test answers those requests itself, blocks real Supabase addresses and reads lot data from the fictional demo, so no account or key is used.

The demo bypasses sign-in only in development and uses an in-memory PGlite database seeded with fictional records. Restart to reset it. Keep it on loopback. Never enter live records in this mode.

## Hosted staff app

**This app and its database hold real records.** Older notes, the [host record](docs/production.md#current-staging-host) and the `staging` command names still call it staging. Never add test records or test accounts here ([D-097](docs/decisions.md#d-097--hosted-staff-app-is-live)).

The [current service](docs/production.md#current-staging-host) uses its own account and resource limits on the existing server. Follow the private release instructions for builds, activation and rollback. GitHub also checks the [Docker option](docs/production.md#isolated-staging-deployment).

Refreshing the same tab restores an active employee session. Sign in again after closing the tab or after the session expires. Every page asks search engines not to index it. Only hosted administrators require an authenticator app. Managers and staff sign in with email and password. Existing authenticator enrollments remain intact. At first admin sign-in, choose **Set up authenticator**, scan the private code and enter the current six digits. Keep the setup screen private. Sign out before leaving a shared device. An idle session ends after 45 minutes and every session ends within 12 hours, each with a five-minute warning. See [release checks](docs/production.md#access-and-recovery-checks) before enabling access.

Use the [production checklist](docs/production.md) for release records, checks and rollback steps. The [security sign-off](docs/production.md#security-sign-off) lists what is still open. Importing the [older records](docs/import.md) remains on hold.

Use Node 22.12+ and put the project's NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in the ignored .env.staging.local file with NEXT_PUBLIC_DEMO=false. Run **npm run staging** and visit http://127.0.0.1:3002 on this computer. **This connects to the live database**, so anything saved is real. It uses a separate build directory. Keep public signup off and gt_internal outside exposed schemas. Never put a service key here.

The first admin is already provisioned. Skip bootstrap on existing projects. Compare migration names and SQL with hosted history before deploying updates because hosted version timestamps can differ. Do not replay migrations by timestamp alone.

Run the access test only on a separate test project with its own settings file, never with the live project's `.env.staging.local`. Provision disposable accounts there for STAFF, MANAGER, ADMIN and DISABLED. Set QA_<ROLE>_EMAIL and QA_<ROLE>_PASSWORD for each in the test process only. Start the app against that test project, then run **node --env-file=YOUR_TEST_PROJECT.env tests/staging.mjs** with Edge installed. The automated test stops at the second factor for admins. Verify admin access after enrollment in a private browser session. Remove test identities and temporary credentials afterward. See [remaining checks](docs/roadmap.md#open-questions-before-live-use).

## Supabase setup

1. Create an isolated Supabase project. Disable public signups. Apply [the initial migration](supabase/migrations/202612140001_lot.sql), [the office rows migration](supabase/migrations/20261214223631_office_rows.sql), [stay pricing](supabase/migrations/20261215071844_stay_pricing.sql), [date-only stays](supabase/migrations/20261215144951_date_only_stays.sql), [date editing](supabase/migrations/20261215151234_edit_stay_dates.sql), [reservation details and history](supabase/migrations/20261215154153_reservation_details.sql), [company accounts](supabase/migrations/20261215160133_customer_accounts.sql), [front desk](supabase/migrations/20261215210352_front_desk.sql), [monthly parking and leases](supabase/migrations/20261215211908_monthly_parking.sql), [reservation names](supabase/migrations/20261215214028_reservation_names.sql), [reservation folio](supabase/migrations/20261216021513_reservation_folio.sql), [lot inspections](supabase/migrations/20261216023706_lot_inspections.sql), [maintenance and incidents](supabase/migrations/20261216024528_maintenance_incidents.sql), [performance reports](supabase/migrations/20261216025518_performance_snapshot.sql), [team permissions](supabase/migrations/20261216030429_team_permissions.sql), [private implementations](supabase/migrations/20261216140156_private_implementations.sql), [folio discounts](supabase/migrations/20261216153000_folio_discounts.sql), [daily checkout](supabase/migrations/20261216160000_daily_overstay.sql) and [lot history](supabase/migrations/20261216170000_lot_timeline.sql) in order, then the remaining files in [supabase/migrations](supabase/migrations) in filename order, ending with [group billing and customer links](supabase/migrations/20261218201500_group_billing_links.sql) and [extra charges](supabase/migrations/20261218233000_extra_charges.sql). Skip migrations already applied. Never run demo SQL there.
2. Create an employee in Supabase Auth. Substitute that user's UUID and name in the bootstrap statement below and run in the SQL editor.
3. Set NEXT_PUBLIC_DEMO=false, NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local or the deployment environment. Keep service keys out of the app. Run `npm run build` and `npm start`.
4. Sign in as the administrator. Invite other users via Supabase Auth and grant access by UUID in [Team](#employee-access-and-activity). Verify staff cannot edit the layout, correct receipts or change employee roles. Test two concurrent booking attempts in this new project before it holds real records.

```sql
insert into public.employees (id,name,role) values ('REPLACE_WITH_AUTH_UUID','First administrator','admin');
```

## Live database backup

Run `node tools/live-backup.mjs` before any change to the [live staff database](docs/decisions.md#d-097--hosted-staff-app-is-live). It needs the Supabase CLI login and the private `.env.staging.local`. It only reads the hosted database. It saves a private copy in **GT Parking Live Backups** in the Windows user folder, rebuilds it in a disposable local Postgres and compares every row. Wait for **Restore test passed**. To test a saved copy again, run `node tools/live-backup.mjs verify "<backup folder>"`. Run one at a time.

The files hold customer details and are not encrypted. Keep them out of Git, OneDrive and chat. Passwords, sign-in tokens and MFA secrets are left out, so employees would set those up again after a recovery. The [daily backup](#automatic-daily-backup) runs this same tool.

The backup covers the public, gt_internal, gt_links, gt_receiver and gt_booking application schemas. Older archives may lack the shared document function. Verification warns for those archives and rehearsal requires a fresh copy. Keep the earlier files for recovery history.

The [employee database already has the six booking migrations](docs/production.md#december-23-employee-database-migration). Use `verify` for current backups. Only on a pre-migration archive, run `node tools/live-backup.mjs rehearse "<backup folder>"` to test the [six booking migrations](docs/production.md#december-23-booking-rehearsal) on the disposable restore. This uses the same private Windows tools as verification. It skips email, checks the original table contents and function permissions, tries a disabled employee with a local sign-in stub and verifies rollback.

The employee database already has the [custom daily rate](#custom-daily-rate). `node tools/live-backup.mjs rehearse-rate "<backup folder>"` was its rehearsal and only works on a backup taken before the update. `node tools/live-backup.mjs rehearse-site "<backup folder>"` was the same for [third-party site payments](#third-party-site-payments). `node tools/live-backup.mjs rehearse-receiver "<backup folder>"` tried the [payment receiver access](docs/receiver-installation.md#stage-1-results) and only works on a backup taken before it was installed. `node tools/live-backup.mjs rehearse-booking "<backup folder>"` tried the [booking page access](docs/online-launch.md#step-2-result) and only works on a backup taken before it was installed. Restores need OpenSSL, which Git for Windows includes.

## Automatic daily backup

The Windows task **GT Parking - Daily live database backup** runs [the daily runner](tools/daily-backup.mjs) on the owner's PC at 9:00 PM and five minutes after each Windows sign-in ([D-106](docs/decisions.md#d-106--automatic-daily-backup)). It takes a [live database backup](#live-database-backup), tests the restore, saves an encrypted copy in OneDrive and checks in with Healthchecks.io.

- **If staff save something during the read,** the backup still works. It reads all records at one moment ([D-117](docs/decisions.md#d-117--back-up-while-employees-work)). Any other failure is tried up to three times, two minutes apart.
- **If the PC is off, asleep or signed out,** the backup runs once the PC is on and signed in. The PC is set not to sleep on mains power.
- **Off-PC copy.** Encrypted files go to **GT Parking - Encrypted Live Backups** in the OneDrive account and with the recovery key already set up for the [portable backups](#portable-onedrive-backups). Each copy is opened and compared, and the run waits until Windows shows it as uploaded. If that takes more than five minutes, it restarts OneDrive once and waits up to 20 more ([D-116](docs/decisions.md#d-116--restart-a-stalled-onedrive)).
- **How long copies are kept.** Nothing is deleted automatically. A backup is about 0.1 MB. Never remove one without the owner's approval.
- **Alerts.** A failed run reports to Healthchecks.io at once. It also emails the owner if no check-in arrives by 9 AM. No message text or business details are sent.
- **If the log says OneDrive has not uploaded the encrypted copy,** the backup itself passed and is on the PC, and the automatic restart did not help. Restart OneDrive by hand, wait until the copy shows as uploaded, then run the task again from Task Scheduler. Delete nothing.
- **History.** Read `daily-log.txt` in **GT Parking Live Backups**. The private alert address is in the same folder.

It depends on this project folder, its private `.env.staging.local`, the Windows Supabase CLI login, the local Postgres tools and the OneDrive sign-in. Do not log out of the Supabase CLI. If one of them stops working, the alert email arrives.

Healthchecks.io check settings: schedule type Cron, expression `0 21 * * *`, time zone America/New_York, grace time 12 hours. Save its address with `node tools/daily-backup.mjs connect`. Run `node tools/daily-backup.mjs test-alert` to fail on purpose. The backup tool then refuses before it reads anything, so the live database is not touched. `node tests/daily-backup.mjs` tests the runner with fictional files. Give the backup its own check. Never reuse the payment receiver's, because its frequent check-ins would hide a missed backup. On December 24 a deliberate failure and a good scheduled run both reported to the backup's own check, and the owner received both emails. The alert for a missed night has not been tried.

**To use an encrypted copy,** decrypt it with age and the recovery key as in [recovery on a different PC](#recover-on-a-different-windows-pc), into a private folder outside OneDrive. Name it `backup.json.gz`, put its SHA-256 in `sha256.txt` beside it and run `node tools/live-backup.mjs verify "<folder>"`. Restoring over the live database is a separate step that needs the owner's approval.

## Local recovery rehearsal

On Windows x64, install pg@8 and @embedded-postgres/windows-x64@17.12.0-beta.19 with npm in a dedicated scratch directory outside the repo using --ignore-scripts. From the repository run **node tests/rehearsal.mjs "absolute scratch directory"**. Reserve loopback port 55673. The test creates a fresh password-protected cluster and loads all migrations. It races two employee bookings, then tests a competing desk request during an online hold. A simulated payment creates one advance. The cold restore compares spaces, customers, rentals, payments and the booking audit. Each run leaves two fictional data directories under its own run folder. Never supply a live database directory.

Test hosted recovery separately. It has not been rehearsed yet. Keep encrypted backups outside the project, restore into an isolated target and verify access, balances, records and attachments before any cutover. See [Supabase backup guidance](https://supabase.com/docs/guides/platform/backups).

## Operations

Select a bay to check in or reserve it. Add payments from the stay. Use Adjust on the original receipt to reverse a mistake or record a refund, then enter any replacement separately. These entries do not initiate transfers. Never enter card details. Review any retained payment after cancellation.

[Requirements](docs/requirements.md) · [Decisions](docs/decisions.md) · [Migration review](docs/import.md) · [Changes](CHANGELOG.md)

## Portable OneDrive backups

The separate desktop task runs at 8:15 PM local time and three minutes after sign-in under the same Windows user. It verifies the local snapshot, encrypts the trial software and database separately using [age](https://github.com/FiloSottile/age) and checks both packages locally. Unchanged revisions reuse encrypted files.

1. Sign in to the intended Windows OneDrive account. Use **GT Parking Recovery Key** privately to verify the secret saved in an independent password manager. Keep the secret out of OneDrive, screenshots, chat and source control.
2. Open **GT Parking OneDrive** to connect the destination or retry. The task waits for a selected account and refuses to substitute another. Only encrypted App and Snapshot files belong in **GT Parking - Encrypted Backups**.
3. Check both files on OneDrive online. A successful task alone does not prove sync. Monitor free space and the backup activity log. No automatic pruning is enabled. Synced deletions can propagate. Keep an independent offline copy.

### Recover on a different Windows PC

Use a new private folder outside synced directories. Download one Snapshot and the App with the matching 20-character software ID. Keep the Snapshot filename. Rename the downloaded App copy to App.tar.gz.age. Place a verified Windows x64 release of age.exe there. Open PowerShell in that folder. Run one line at a time and stop on error.

```powershell
$secret = Read-Host 'Recovery key' -AsSecureString
[Net.NetworkCredential]::new('', $secret).Password.Trim() | .\age.exe -d -i - -o App.tar.gz App.tar.gz.age
tar.exe -xzf App.tar.gz
.\Restore.cmd
```

Enter the saved key again when prompted. Open **Open recovery copy.cmd** in the separate recovery folder. Verify the banner, employee permissions, latest stays, payments and balances before switching. Protect the extracted files as private business data. See [the recovery decision](docs/decisions.md#d-048--portable-trial-backups).

### Cancel a closed stay

For an accidental or training entry, a manager or admin can open **Front desk ? Departures**, select the past checkout date and open the stay. Choose **Cancel closed stay**, enter a reason and confirm. This removes charges from reports and keeps the checkout history. Review any payments separately. Cancellation does not issue a refund.
