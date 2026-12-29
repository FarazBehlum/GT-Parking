# Decision log

[Knowledge base](../README.md)

## D-001 · Maintain documentation during project work

Accepted on 2026-12-14 by the project owner.

Review the knowledge base when working on GT Parking. Publish relevant changes in the same session. There is no scheduled review.

For future decisions, record the date, context, choice, rationale, and affected requirements. When a decision changes, link the old entry to its replacement.

## D-002 · Lot and financial records

Use Eastern time and USD. The plan is an approximation. Space IDs stay fixed through layout changes. Future assignments use half-open time intervals. An open-ended stay reserves the space until checkout or until staff supply a departure. Actual occupancy always requires checkout.

Staff can set a pending walk-in price once. A checkout with debt preserves the balance. Cancellations stop the rental charge and leave any receipts for manual review. Confirm these policies before rollout.

## D-003 · Legacy records

Older reservations may have no assigned space. Preserve that uncertainty. New reservations use numbered spaces. Legacy Card means Square. Do not infer payments from a running balance or link people solely by name.

## D-004 · Office parking

The confirmed layout replaces the preliminary diagonal row beside the office. Both groups of seven are in front of the building. Preserve any manually adjusted coordinates or angles for staff review.

## D-005 · Same-day availability

Today starts at the current time so a completed stay earlier today cannot rule out a space. Use the next Eastern midnight as an editable default departure. For a later start today, staff use Scheduled arrival. Both searches check the entire interval.

On December 15 we extended this rule to the scheduled form. Treat a blank time or an elapsed minute on today's Eastern date as an immediate arrival. Never backdate a check-in or silently change the requested departure.

## D-006 · Front desk

Use the lot's Eastern calendar day. Keep unclaimed reservations visible across midnight as late arrivals until staff act. At the expected departure time, move a parked truck from Departures to Overdue without releasing its space. An open-ended stay has no deadline. Keep it in Stays until staff agree on a departure or check it out.

## D-007 · Daily and monthly pricing

Bill each started 24-hour period using elapsed time. Keep the original rate and quoted start for extensions. Earlier stays keep their agreed totals without inferred rates. Monthly prices cover a single negotiated charge. Pending walk-ins without departure use elapsed time through pricing.

Staff choose a rate before taking payment. A partial payment leaves that total unchanged. Confirm how staff should handle a customer switching payment methods after the quote or splitting a payment across methods.

## D-008 · Customer documents

The owner confirmed (864) 524-8244 as the GT Parking office number. It replaces the callback number on the original sample.

Text drafts use the customer phone number and a summary of the selected document. Staff can edit both without changing the customer record. The messaging app handles sending. File sharing is separate and requires a recipient selection in the destination app.

Invoices present parking and due dates without clock times. This display choice leaves D-007 elapsed-time billing, payment history, receipts and booking confirmations unchanged.

Use the approved GT Parking logo and office contact details. Generate documents locally from one stay, with separate invoice, receipt and confirmation references. Include the issue date, terms, vehicle, service dates, quantity, rate, charges, transactions and outstanding amount. Staff choose the recipient and send from their own mail or sharing app. The app does not store sent copies or delivery status.

**Open question.** Confirm whether the quoted prices include tax or require an additional charge. Preserve D-007 totals until confirmed. The [Florida parking guidance](https://www.floridarevenue.com/taxes/tips/Documents/TIP_25A01-11.pdf), [county surtax table](https://floridarevenue.com/forms_library/current/dr15dss_26.pdf) and [sales tax invoicing guidance](https://floridarevenue.com/taxes/taxesfees/Pages/sales_tax.aspx) inform the review. The [federal invoice checklist](https://www.acquisition.gov/far/32.905) is a design reference for itemization.

## D-009 · Date-only stays

This replaces the time-entry rules in [D-005](#d-005--same-day-availability), the daily calculation in [D-007](#d-007--daily-and-monthly-pricing) and the document time display in [D-008](#d-008--customer-documents) for new date-based bookings.

Use Eastern calendar dates. Bill the difference with a one-day minimum and hold the space until the midnight following the departure date unless staff check out the truck sooner. Monday to Tuesday costs one day and holds both dates. Actual check-in and checkout remain timestamped. Under D-006, an arrival becomes late the next day and a parked truck becomes overdue after its departure date. Existing timed stays retain their original deadlines and prices. A date-based extension preserves at least the quoted number of days.

## D-010 · Editing a stay

**Edit dates** replaces **Extend stay** in the interface. It uses [D-009 calendar billing](#d-009--date-only-stays) and allows shorter stays as well as extensions. Recalculate daily charges from the revised arrival or the original rate start for parked trucks. Keep monthly and fixed totals. Preserve actual check-in, payments and stay ID. Reject a conflicting or stale edit and keep the original stay intact. Record the previous values in the existing employee event history. Staff must send any revised confirmation separately.

## D-011 · Confirmation numbers

Use the existing confirmation document reference from [D-008](#d-008--customer-documents). Format the unique stay ID with the CNF prefix and at least six digits. Previously issued numbers remain valid without a database backfill. Treat the number as a lookup reference only. Employee access controls still apply. Invoice and receipt references retain their own prefixes.

## D-012 · Calendar and reservation corrections

The owner selected the calendar and fuller editing for this release. The calendar uses the [D-009 date rules](#d-009--date-only-stays) and keeps Availability as a separate search. Any approved employee can change an agreed rate with a reason. Changing an assignment selects an existing customer and a vehicle belonging to that customer. Correct shared contact and vehicle records separately. Confirm reassignment of a stay with payments. Keep refund and correction permissions unchanged.

## D-013 · Reservation history

Record the employee name, time, previous values and new values with the write. Include payment adjustments by their original stay and shared profile corrections only for stays linked when the correction was made. Keep the log internal. For older records, use the next before-image or the current row when no after-image exists and identify those entries as historical. A document download or message draft does not establish that a customer was contacted.

## D-014 · Company accounts and drivers

A company is one billing profile. Each space keeps its own confirmation under D-011, invoice, payments and history. A group shares dates, terms and a per-space rate at creation. Staff can later edit each live reservation independently under D-012.

A contact is not automatically an authorized driver. Every company check-in requires current authorization. Approved employees confirm additions and revocations with the company. Revoking a driver preserves previous check-ins and records the change on linked stays under D-013.

## D-015 · Bottom edge of the lot

The operator confirmed a wall between 112 and 113–116 and a second entrance left of 105. The diagram labels the existing entrance beside 113–116 as Entrance 1. The lane path and wall length are approximate. Space numbers and the [office rows](#d-004--office-parking) stay unchanged.

## D-016 · Entrance 1 gate

The gate sits above 113 and 117 on the map. Show it across the Entrance 1 lane from the wall toward the office, supplementing D-015. Its width is approximate.

## D-017 · Entrance 2 gate

The operator confirmed a second gate at Entrance 2. Its position just inside the lane left of 105 is approximate. This supplements D-015 and D-016.

## D-018 · Office email

Use gt.businessgroupfl@gmail.com alongside the office phone from D-008 on customer documents and in message drafts. Staff continue to choose the sending account in their mail app.

## D-019 · Compact map

The straight approach from Entrance 2 replaces the curved approach in D-015. Reduce horizontal stretching and use more of the gray area for spaces 39–88 and 105–112. These are display adjustments only. The gates in D-016 and D-017 and all saved position data remain in place.

## D-020 · Desktop map width

Replace the narrow width cap from D-019 with a responsive desktop fit. Keep the straight lane and compact rows. Limit stretching on ultrawide screens, preserve label proportions and show the office status symbols beside space numbers when there is room.

## D-021 · No-shows

The operator chose manual release on or after the arrival date in Pompano Beach, even for prepaid reservations. Require a reason. Record the no-show as a distinct outcome on a cancelled stay so it cannot block inventory or accrue new charges. Retain all payment records and the confirmation. Refunds remain a separate action.

## D-022 · Waiting list and handover

Waiting requests do not hold inventory. The staff member selects an available space and verifies customer details. Closing the request and creating the stay share one transaction. Match warnings are advisory because companies can book multiple vehicles. Shift notes are shared among approved employees until marked done. The latest 75 actions provide a quick overview alongside the detailed per-stay history in D-013.

## D-023 · Monthly agreements

Extend [D-007](#d-007--daily-and-monthly-pricing) and [D-014](#d-014--company-accounts-and-drivers) for recurring monthly stays. Employees approve each renewal, with a reason for rate changes. Each billing period has its own invoice, payment allocation and balance under one stay confirmation. Monthly due dates use the original anniversary, clamped to the last day of a shorter month. The next anniversary returns to the original day when possible. No automated charges or messages.

## D-024 · Fixed-term leases

One space stays exclusive to its lessee through the inclusive end date for one agreed amount. Visit tracking is omitted, so leased spaces count as held inventory and do not imply a truck is physically present. Any approved employee may end the lease early with a reason. Retain payment history and the agreed total. Early release does not calculate an automatic refund or credit. Confirm any separate settlement policy before rollout.

## D-025 · Reservation names

An individual’s optional company name belongs to the stay. A fleet booking uses the shared company profile plus the name of the person making the reservation. This extends D-014 without granting the contact permission to check in a truck. No personal names are inferred for earlier fleet bookings.

## D-026 · Advances and extra days

A deposit pays toward parking. Partial payments and changes of tender keep the agreed rate. An explicit rate change needs a reason. Staff review additional days at the current agreed daily rate and confirm the dates before any increase. Tax treatment remains open.

## D-027 · Shared daily close

Combine all employees by Eastern calendar day and retain employee attribution per receipt. Count cash collected after refunds, excluding opening cash and expenses. Reconcile Zelle and Square separately. The demo lets an approved employee record the count and preserves earlier counts if new receipts arrive. Close permissions confirmed in [D-031](#d-031--employee-permissions).

## D-028 · Lot inspections

Staff use both walks and camera reviews. An empty spot assigned to a checked-in truck means temporarily away unless staff explicitly request review. Empty leased spaces are expected under D-024. Neither absence changes billing or availability. The demo uses a single shared round, one saved observation per space and documented partial completion. Confirm photo retention and access before live use.

## D-029 · Maintenance and incident access

All approved employees may read incident details and photos. Repair work can link to an incident while keeping its own status and history. An explicit repair hold uses the existing availability check. Staff must record the resolution and confirm the repair check before releasing that hold. Other blocks remain separate. Reopening a report requires a note and leaves availability unchanged. Retention of photos and historical incident records remains open.

## D-030 · Reporting basis

Show agreed charges and net receipts side by side. Use the space assigned at each parking period’s start for the full agreed charge. Exclude cancelled stays and no-shows from charges. Include retained payments and advances in receipts. Use the original payment’s space for refunds and corrections. Fall back to the recorded assignment if earlier history is unavailable. Net cash deducts dated expenses. This report measures cash activity and agreed prices without estimating accrual income or taxes.

Use elapsed Eastern time through the refresh timestamp. Split checked-in hours at recorded moves. Temporary absences still count as checked in. Measure leased hours separately until the earlier of release and contract end. Include every numbered space in the denominator, even while blocked. Incomplete records can understate utilization.

Open invoices use current balances across all dates, independent of report dates. Age each unpaid installment from its own due date. Unpriced and cancelled stays contribute no receivable.

## D-031 · Employee permissions

The owner chose admin, manager and staff roles. All approved employees may finalize a shared daily close, view Reports and export CSVs. Admins and managers may record refunds and corrections with a reason, replacing the earlier admin-only rule. Only admins edit access and map positions. Disabled is an access state. Preserve historical records when disabling an account.

The demo gives managers and admins a team activity view. Reserve access-change reasons for admins. Separate employee accounts preserve attribution. Access changes require a reason, a current account version and a different administrator from the affected user. See the [permissions table](../README.md#employee-access-and-activity).

## D-032 · Staging and migration review

Use a separate hosted staging project with invite-only access and a local web server. Keep elevated database functions in an unexposed schema behind caller-rights wrappers. Direct table access remains restricted. The [D-031 permissions](../README.md#employee-access-and-activity) passed hosted sign-in checks, including denial of app data to a disabled employee.

Keep real exports and review files outside the repository. A matching stay identifier and space suggest a link for staff review. Never assign a historical space by inference or turn a prior balance into a new receipt. See [migration review](import.md).

## D-033 · Stay identity during migration

Clarifies [D-032](#d-032--staging-and-migration-review). Match a stay by its unique ID, even if a payment shows a different space. Keep assignment conflicts for review. The app confirmation follows the rental ID across moves. Payment records reference that same rental. Verify the number of collections independently from the number of parking days.

## D-034 · Historical agreements

Extend [D-033](#d-033--stay-identity-during-migration) by keeping each source observation separate during [agreement review](import.md#agreements-and-dates). A daily quote can corroborate a proposed departure year. It does not authorize billing. Resolve conflicting monthly rates, dates and identity links before scheduling renewals.

## D-035 · Private corrections

Follow [D-034](#d-034--historical-agreements) using an explicit list of approved date cells. Preserve unresolved departure conflicts independently from agreed balances. A difference between a monthly rate and an earlier payment is due only if that rate applies to the paid period.

## D-036 · Monthly discounts

Clarifies [D-035](#d-035--private-corrections). Use one agreed amount per monthly period. A partial payment leaves the difference due until another payment or an explicit discount covers it. Preserve the agreed rate, payment history and discount record independently. Never infer a discount from a paid label.

## D-037 · Employee discount permissions

Extends [D-036](#d-036--monthly-discounts). Every approved employee may apply and reverse invoice discounts with a reason. Keep both entries. Limit each discount to the unpaid invoice amount. Keep payment corrections and refunds subject to [D-031](#d-031--employee-permissions). Never record a discount as money received.

## D-038 · Elapsed daily parking

Updates [D-026](#d-026--advances-and-extra-days). Keep date-only quotes and count elapsed time from actual check-in at [daily checkout](../README.md#daily-checkout). Charge each started 24-hour period beyond the days already billed at the agreed daily rate. Staff confirm the additional amount without changing the planned departure. A shorter stay does not automatically reduce the agreed charge.

## D-039 · Local occupancy review

The owner chose local handling of real occupancy data and fictional testing. The [physical occupancy review](import.md#physical-occupancy) follows [D-033](#d-033--stay-identity-during-migration) for exact stay IDs. Review disagreements explicitly and preserve prior observations. Neither approval nor a hold writes to live inventory. Future hosted transfers require separate authorization.

## D-040 · Identity and receipt matching

Extends [D-039](#d-039--local-occupancy-review) with a separate local review shared by the customer and payment tabs. The owner chose suggestions with admin confirmation for each identity link. Admins can link a receipt without a matching ID to a verified stay or reservation with a reason. Retain original identifiers, respect [D-033](#d-033--stay-identity-during-migration) and keep customer decisions separate from money allocation. No automatic posting or merging.

## D-041 · Readiness and opening balances

Extend [D-040](#d-040--identity-and-receipt-matching) with a consolidated local review. Use the latest decision for each source item. Exclude confirmed duplicates from receipts and keep customer credits separate from opening debt. Count flagged or held rows once each. Readiness describes the loaded evidence and never triggers an import.

## D-042 · Full-day lot views

Keep [Live](../README.md#parking-map) as the initial operational map. Date views are read-only. Count distinct committed spaces over a full Eastern calendar day separately from instantaneous occupancy. Summarize today and the next six days (superseded by [D-043](#d-043--compact-map-controls)). Use recorded history for past placement and label gaps unknown. A projection does not guarantee availability or change the elapsed billing rule in [D-038](#d-038--elapsed-daily-parking).

## D-043 · Compact map controls

Replace the seven-day strip and day shortcuts from [D-042](#d-042--full-day-lot-views) with a single date picker and Live button beside Status to make more room for the map. Keep Live as the default and preserve the full-day calculation for selected dates.

## D-044 · Opening folio checks

Extend [D-041](#d-041--readiness-and-opening-balances) with separate approved and unresolved amounts. Keep reviewed debt visible while staff verify stay and monthly identities, payment records and outstanding receipt questions for that stay ID. Recompute classifications from the latest decisions without changing the reviewed balance. See the [review procedure](import.md#readiness-dashboard).

## D-045 · Trial recovery

Keep [trial recovery](../README.md#private-trial-recovery) local under the Windows user. Preserve completed encrypted snapshots and check each backup independently. Restoring creates a separate instance so staff can review differences before switching. Off-device recovery and retention policy remain open.

## D-046 · Trial financial reporting

Classify individual stays and expenses independently of the customer profile. Keep test entries accessible in operations while filtering totals, CSV exports and daily close consistently. Use a private baseline and append-only decisions that travel with [trial recovery](#d-045--trial-recovery). Preserve finalized daily counts. See [report controls](../README.md#private-trial-financial-reports).

## D-047 · Private trial sign-in

Keep the Windows launcher as the outer access check and require [individual local accounts](../README.md#private-trial-employee-access) inside it. Store salted scrypt password hashes and single-use activation code digests in the encrypted trial database. Set the database actor for every authorized operation in the serialized runner. Preserve historical demo employees for attribution only. Hosted authentication is unchanged. Recovery of a sole administrator's lost password remains open.

## D-048 · Portable trial backups

Extend [D-045](#d-045--trial-recovery) with a separate [OneDrive copy](../README.md#portable-onedrive-backups). Keep a verified recovery key in an independent password manager and a Windows-protected working copy for local checks. Bind delivery to the chosen account. Restore to a separate folder with fresh Windows protection. Sync and a same-machine recovery passed. A second-device drill, retention policy and independent offline storage remain open.

## D-049 · Shift navigation

Order [staff and manager navigation](../README.md#shift-navigation) by expected shift workflow. Keep the same primary order for both roles and give managers a dashboard shortcut. Group related tools and keep Team available to managers while reserving access changes for admins. Preserve admin navigation and live map defaults. Review the order with employees after several shifts. No click tracking was added.

## D-050 · Hosted access and offline recovery

The original hosted browser used in-memory credentials. [D-058](#d-058--session-restore-on-refresh) replaces that storage choice. Require an active Supabase session, current employee access and administrator verification in the database. Use separate [desktop trial access](../README.md#private-trial-employee-access). Keep the offline recovery pair on a disconnected drive with its key stored separately. A synced folder alone cannot establish independent recovery. See [release checks](production.md#access-and-recovery-checks).

## D-051 · Manager verification

Extend [D-050](#d-050--hosted-access-and-offline-recovery) to hosted managers. Both the session and the access token must confirm the second factor before the app returns business data. Staff sign-in and Windows trial accounts stay separate.

## D-052 · Admin-only verification

Replaces the manager requirement in [D-051](#d-051--manager-verification). Require MFA only for hosted administrators. Recheck privileges on each operation, including after promotion. Preserve existing factors, roles and the Windows trial.

## D-053 · Shared customer corrections

Expose the same audited customer edit to all approved roles in the directory and on stays. Use a [profile change log](../README.md#customer-corrections) independent of bookings. Keep reservation-specific contacts separate.

## D-054 · Staging isolation

Prepare an [isolated staging release](production.md#isolated-staging-deployment) on the existing Hetzner host. Confirm available resources, proxy ownership and DNS management before activation. Leave all business records and other sites in place.

## D-055 - Pre-hosting checks

Keep hosting on hold. Require a dedicated [fictional browser test server](../README.md#fictional-browser-tests) for workflows that can create transactions. Include trial access, reporting and migration review tests in continuous integration. Keep hosted sign-in and independent recovery as separate [release checks](production.md#release-review).

## D-056 · Staging on the shared host

Accepted on 2026-12-17 by the project owner. Carries out [D-054](#d-054--staging-isolation) and leaves the hosting hold from [D-055](#d-055---pre-hosting-checks) in place for real records.

Private staging is live on the existing Hetzner server at a subdomain of the Netlify-registered business domain, using the staging Supabase project. It uses pm2 with a Git checkout instead of Docker because Docker is not installed on that server. DNS was added at the provider that already manages the domain. Real records, migrations and public release stay on hold. A separate production server remains a requirement before live use. See [current staging host](production.md#current-staging-host).

## D-057 - Missed checkout

Allow administrators to record an earlier actual departure on an eligible active stay. Use the existing [daily charge rules](../README.md#daily-checkout) with the verified departure as the cutoff. Keep the staff and manager checkout flow unchanged. Do not infer a departure from a planned date or an inspection.

## D-058 · Session restore on refresh

Store the hosted and desktop trial session credentials in browser tab storage so a reload can restore a valid session. Validate active employee access and session expiry on the server before opening the workspace. Use a 45-minute inactivity timeout for hosted and desktop trial sessions. Restoring a session does not count as activity. Follow the existing administrator verification and session limits in [hosted staging](../README.md#hosted-staff-app).

## D-059 · Interface polish and search exclusion

Keep the existing palette, layout and workflows, and match hover colors to that palette. Present sign-in and loading on one branded card with the same labels and messages. Align money and action columns in receipt and stay lists. Keep status colors visible when pointing at a map space or list item. Add a skip link past the header and navigation. Serve a site icon, a robots file that disallows all paths and a no-index tag on every deployment. These changes leave permissions, data and billing rules unchanged.

## D-060 · Map status colors

Keep the status meanings, symbols and order. Choose space colors that stay distinguishable as a set, including for common color blindness, and keep at least 4.5:1 text contrast on every filled space. Monthly in the date view shares the Leased hue at a lighter shade because seven distinct solid colors cannot all stay separable. Every space keeps its number and symbol, so status never depends on color alone. Separate neighbouring spaces with a thin gap. This replaces the earlier space colors. The hover behaviour in [D-059](#d-059--interface-polish-and-search-exclusion) still applies.

## D-061 · One-click email in the demo

Offer a single **Send** action for the selected invoice, receipt or confirmation, next to the existing email draft. Run it only in the fictional demo for now. The demo checks the address, the stay and the document number, records the send as an employee action and delivers nothing. Hosted staging and the desktop trial keep [D-018](#d-018--office-email): staff send from their own mail app. A hosted version needs an email service, a verified sender on the business domain with replies to the office email, server-side checks of the employee and stay, and the same activity record. Choosing that service is an open question in the [roadmap](roadmap.md#open-questions-before-live-use).

## D-062 · Resuming work after a reload or sign-out

Warn five minutes before an automatic sign-out or trial lock. **Stay signed in** refreshes the existing idle timer through the current session check; the 12-hour hosted limit can only be acknowledged. Keep the open page, panel and any unfinished new-record form in browser tab storage for the signed-in employee, for up to 12 hours, and clear it on **Sign out**. Reopen edit forms for existing stays, payments and profiles at their stay or profile instead of restoring older entries, so their version checks still start when the form opens. If a save may already have been recorded, reopen its stay or space instead of the form. Server session rules, permissions and data are unchanged. This builds on [D-058](#d-058--session-restore-on-refresh).

## D-063 · Marking open spaces empty

During an inspection round, let an employee mark every unchecked space with no vehicle on record (unassigned, reserved for today or blocked) as **Empty** in one confirmed step, after logging the vehicles they see. Checked-in and leased spaces are never included, so an absent truck is always checked on its own. The confirmation lists the spaces. The database checks each listed space against its current assignment and saves all of them or none. Each check records the employee, source and the note "Marked empty with the other open spaces", and stays unchangeable like other checks. This extends [D-028](#d-028--lot-inspections) and needs the [inspection migration](../supabase/migrations/20261218075730_inspection_mark_empty.sql) on hosted databases.

## D-064 · Performance report PDF

Offer **Download PDF** on Reports. Build it in the browser from the same figures as the page, for the selected dates, with balances as of the latest refresh, so nothing is uploaded and no server change is needed. Match the invoice style: GT logo, navy and teal, Helvetica. Charts use two series colors checked for color-blind separation and contrast, and a single teal scale for the space grid, with numbers on every cell so color is never the only cue. For ranges under 31 days, daily figures now also carry charges, receipts and expenses; monthly figures and totals are unchanged. The calculation rules remain those in [D-030](#d-030--reporting-basis).

## D-065 · Customer PDF availability

Load the invoice, receipt and confirmation generator with the app. This increases the initial download so employees can still open documents after a deployment retires older JavaScript files. Generate each PDF only when requested.

The [performance report PDF](#d-064--performance-report-pdf) follows the same rule. Its generator first loaded on demand and failed in tabs left open during a deployment; it now loads with the app as well.

## D-066 · Report scope and payment shares

Extend [D-064](#d-064--performance-report-pdf) with full and filtered PDF downloads. Space results follow the period, search and sort. Outstanding invoices use their current age across all dates. Show the share of incoming payments before refunds and corrections so a refund for a previous period cannot inflate a method’s share. Keep signed adjustments and net receipts visible.

## D-067 · Unused employee accounts

Use [Team](../README.md#employee-access-and-activity) to remove duplicate logins. The existing employee write lock and version check protect the decision. Foreign keys prevent removal of employees linked to transactions, inspections or other work. Delete the employee and login together and record the administrator, prior account, and reason in the same transaction. Disable access for employees with history. See the [migration](../supabase/migrations/20261218160954_delete_unused_employee.sql).

## D-068 · Group leases and group documents

Let **Group reservation** create fixed-term leases. Each space is saved as its own lease through the existing single-lease rules, with one full amount per space, so moving, ending early and payments work exactly as for one lease. The spaces share a group, and the group’s first stay gives the group number.

Offer one invoice and one confirmation for the whole group, numbered INV-G or CNF-G with that number and a period suffix for monthly groups. List every current space with its confirmation number and amount and total charges, discounts, payments and balance across them. Cancelled spaces drop off. Keep receipts per space, because each payment belongs to one stay. Recording one payment across several spaces is a later change. This extends the [lease rules](#d-024--fixed-term-leases) and [company accounts](../README.md#company-accounts) and needs the [group billing migration](../supabase/migrations/20261218201500_group_billing_links.sql) on hosted databases.

## D-069 · Customer document links

Let staff send any customer a link to an invoice, receipt or confirmation, for one stay or a whole group, as an alternative to a PDF. The link opens a page that rebuilds the document from current records, so it always shows the latest balance, and offers download and print. It needs no customer account.

- **Code.** A random code with 244 bits of randomness goes after # in the link, so browsers do not send it to the server or its logs. The database keeps only its SHA-256 fingerprint and the full link is shown once.
- **Limits.** Links expire after 30 days. Staff can turn one off at any time, and it stops working when its stays are cancelled. A receipt link needs a payment; group links cover invoices and confirmations.
- **Access.** Visitors reach a single function that checks the code and returns only the fields printed on the document, never notes, drivers, employees or other stays. The links table and every staff operation stay closed to visitors.
- **Records.** Creating and turning off a link go through the employee session checks and appear in the change log. Each open is counted with its first and latest time.

Review the public page and function during [security sign-off](production.md#security-sign-off) before customers receive links. Not available in the desktop trial, which has no public address.

## D-070 · Front desk days

Let **Arrivals** and **Departures** on Front desk show any day. Today stays a work queue, unchanged: reservations still to arrive through today, and trucks still due out today. Any other day is a list for that date in Eastern time. A stay counts as arriving on the day it checked in, or on its booked arrival if it has not arrived, and as leaving on the day it checked out, or on its booked departure if it has not left. Earlier days therefore show who arrived and left, with times, plus reservations that never arrived and trucks that overstayed. Later days show bookings. Leases and cancelled stays are not listed, as for today. **Overdue** and the other lists ignore the chosen day. The rules live in [desk-lists.ts](../app/desk-lists.ts) and are checked with fixed dates by `npm run test:shift`.

## D-071 · Extra charges

Let any approved employee add a charge for an extra service to a priced stay that is not cancelled. Each charge has a note of what it is for, from 1 to 100 characters, and an amount from $0.01 to $10,000.00. A monthly stay puts it on one invoice period. Like discounts ([D-036](#d-036--monthly-discounts), [D-037](#d-037--employee-discount-permissions)), charges are signed, append-only entries on the stay. Removing one adds a negative entry that points to the original and records the reason. Removal is refused while payments on that invoice would exceed its total without the charge, so staff refund first.

The agreed price, rates and extra-day calculations stay unchanged. Balances, payment limits, edits that compare a new total with payments, company accounts and performance reports add active charges to parking. Invoices, receipts and confirmations list each active charge as its own line under the parking charge, or under its space on a group invoice. They show one total without separate parking and extra charge subtotals, so a typical invoice stays on one page. Customer links receive only active charges, with the note, amount and date. Whether extra services need sales tax stays part of the [open tax question](roadmap.md#open-questions-before-live-use).

## D-072 · Staying list

Add **Staying** to Front desk, between **Departures** and **Overdue**, listing every stay checked in now, overdue stays included. It is the lot as it stands, so it ignores the day chosen for arrivals and departures ([D-070](#d-070--front-desk-days)) and has no date box. Rows go by space number, unassigned last, rather than by time, so the list reads like the lot. Each row shows the check-in and due-out dates, with a year only outside the current year, and marks **Due out today** and **Overdue** with the same rules as those lists. A line above the list counts stays, due-out and overdue stays, and follows the search. Leases are not listed because they hold a space without a check-in; the map and **Monthly & leases** show them. On phones the four lists share the first row of tabs and the three tools the second.

## D-073 · Invoice as an image

Add **Copy image** and **Download JPG** beside **Download PDF** in Invoices & receipts, after customers found the link in a text was not always tappable (some phones turn off links from unknown numbers). Build the picture in the browser from the same page images as the PDF, so it always matches it; nothing is uploaded and no server change is needed. Every page is stacked into one image, with a thin grey gap between pages, so a two-page invoice is still one picture to paste. The clipboard gets a PNG, the only picture type browsers reliably accept there; the download is a JPEG named like the PDF, such as GT-Parking-INV-000157.jpg. Copying starts straight from the tap, as Safari requires. Where a browser cannot copy pictures, the panel says so and points to **Download JPG**. The PDF stays the official copy for records ([D-065](#d-065--customer-pdf-availability)).

## D-074 · Manager backdated checkout

Managers can record a verified earlier departure during their shift. This replaces the admin-only restriction in [D-057](#d-057---missed-checkout). Keep the same [stay eligibility, charge preview, confirmation and audit trail](../README.md#backdated-checkout) for both roles. Staff continue to use standard checkout.

## D-075 · Backdated check-in

Give admins and managers a separate [Backdated check-in](../README.md#backdated-check-in) for vehicles still on site. This complements [D-074](#d-074--manager-backdated-checkout). Save the stay and prior receipts together after reviewing the balance. Calculate monthly periods from the original anniversary at one confirmed rate. Record date-only receipts at noon Eastern on the original business day and keep the current timestamp for the audit event. Only earlier days qualify, so today's collections still use the regular payment form.

## D-076 · Card fee at payment

Replace the payment-method pricing in [D-007](#d-007--daily-and-monthly-pricing) with one $30 daily quote. Record the actual method when money is received. The optional [5% card processing fee](../README.md#card-processing-fee) uses the amount being paid and rounds to cents once. Keep it separate from parking so it never changes daily overstay rates or monthly renewals. Preserve existing quotes and receipts. Record gross amounts, tie the fee to the receipt and reduce it proportionally on reversal.

The employee payment screen remains a manual ledger. See [D-078](#d-078--online-reservations) for online reservations. The configured percentage exceeds [Square’s published surcharge cap](https://squareup.com/help/us/en/article/8596-set-up-and-manage-card-surcharges). Show that warning at entry. The employee screen does not initiate processor charges.

## D-077 · Split payment card fees

Extend [D-076](#d-076--card-fee-at-payment) to [split payments](../README.md#card-processing-fee) in the manual ledger. Choose the method on each receipt. Only the explicit credit fee option adds 5% to that receipt’s base. Round each fee separately, post each receipt to its own method and keep the parking balance independent of the fee. A reversal affects only its own receipt. Show the [Square restriction on split payments](https://squareup.com/help/us/en/article/8596-set-up-and-manage-card-surcharges) before confirmation.

## D-078 · Online reservations

Extend [D-076](#d-076--card-fee-at-payment) and [D-077](#d-077--split-payment-card-fees) with a separate [online flow](online-booking.md). The owner selected $30 per day, $210 per week and $750 for the first month, with no scheduled rate change. Weekly online stays were later removed by [D-085](#d-085--online-booking-without-weekly-stays). Keep manual monthly renewal. Take the full parking price at Square checkout without the manual fee. Select from the entire unblocked lot, with a 15-minute hold that also protects against competing desk bookings.

Use a signed notification and a fresh Square payment lookup before recording a reservation and its advance in one transaction. A return to the website alone never confirms a stay. Staff review late and mismatched payments. Keep the public request form until isolated sandbox verification and the release review are complete.

## D-079 · Square webhook registration

Extend [D-078](#d-078--online-reservations) with [notification URL registration](online-booking.md#register-the-notification-url). Square displays the signature key after subscription creation. Let the URL answer connectivity checks independently while keeping payment processing gated on complete configuration, signature verification and the Square payment lookup.

## D-080 · Sandbox verification and Apple Pay

Extend [D-079](#d-079--square-webhook-registration) with a [Sandbox verification mode](online-booking.md#verify-the-sandbox-connection) that checks signed payment notifications without opening the booking form or writing to the PMS. Enable [Apple Pay](online-booking.md#apple-pay) on the hosted Square link. Square determines wallet availability. Use the existing full-price payment flow for either tender and keep real checkout disabled until isolated booking and release checks pass.

## D-081 · iPhone wallet test

Extend [D-080](#d-080--sandbox-verification-and-apple-pay) with a temporary [Safari test](online-booking.md#iphone-wallet-test). Square's hosted Sandbox checkout cannot process Apple Pay. Use the Sandbox Web Payments SDK on a verified domain with a short-lived invitation, fictional data and a separate in-memory ledger. Recalculate the amount and confirm Square's payment before recording the test stay. The public reservation form, production checkout and employee ledger remain separate.

## D-082 · Booking confirmation emails

Extend [D-078](#d-078--online-reservations) with an automatic [confirmation email](online-booking.md#confirmation-emails) after each verified online payment. The owner chose [Postmark](https://postmarkapp.com/developer/user-guide/send-email-with-api) as the email service. This also answers the service question in [D-061](#d-061--one-click-email-in-the-demo). Staff one-click sending stays demo-only until it is built on the same service.

Queue the email in the same database transaction that posts the stay, so every confirmed booking has exactly one queued message and payments sent to review have none. The every-minute cleanup run sends queued messages through Postmark and records each send in team activity. A slow or failing email service never delays or fails a payment notification. Retry failed sends for up to a day, then leave a shift note asking staff to give the driver the confirmation number by phone. Send from an address on the business domain with replies to the office email from [D-018](#d-018--office-email). Checkout in `production` mode stays closed until Postmark is configured.

**On hold since 2026-12-22.** The owner paused Postmark and the email system. The owner approved `reservations@gttruckparking.com` as the sender just before the pause. The code stays in `main`, but it isn't deployed and its migration isn't applied anywhere. Don't create the Postmark account, add DNS records or apply the [email migration](../supabase/migrations/20261222200000_booking_confirmation_emails.sql) until the owner resumes this work. If checkout launches first, remove the production requirement for the Postmark settings in a new decision linked here. [D-084](#d-084--checkout-without-email-settings) did this.

## D-083 · Payment review fixes and hold release

Extend [D-078](#d-078--online-reservations) after the review of the first checkout build. Judge a late payment by the payment time in Square's record, not by when the notification is processed, so a resent notification can't cost an on-time payment its stay. When a hold expired before its notification arrived, confirm only if the space is still free. Otherwise send the payment to staff review.

A second payment on an order that's already paid keeps the confirmed stay, is acknowledged and leaves one staff note, however often Square resends it. Customers see what happened and what to do for a duplicate checkout, a changed or expired hold and a price change. A customer who goes back, or returns from Square without paying, can continue to the same Square link or start over. Starting over releases the hold only after Square cancels the link's order, so the released link can no longer be paid. The [migration](../supabase/migrations/20261222210000_online_payment_review_fixes.sql) carries these changes.

## D-084 · Checkout without email settings

Replace the rule in [D-082](#d-082--booking-confirmation-emails) that `production` checkout stays closed until Postmark is configured. Production checkout no longer requires `GT_POSTMARK_TOKEN` and `GT_MAIL_FROM`. The owner chose this while emails are on hold, so online payments can launch without them. Customers see their confirmation number on screen, as they do today. Leave the [email migration](../supabase/migrations/20261222200000_booking_confirmation_emails.sql) unapplied while emails are on hold. Otherwise it queues names and addresses that are never sent. When emails resume, set both values and apply the migration together. A sender that is set must still be a valid address.

## D-085 · Online booking without weekly stays

Replace the weekly option in [D-078](#d-078--online-reservations). The owner removed it on 2026-12-22 after the Sandbox checks showed that online weekly stays were saved with no rate plan. Their invoices read "Parking charge" and, unlike daily stays, they wouldn't prompt staff for extra days after the week. Online booking now offers **daily at $30** and **monthly at $750** only. The booking form has no Weekly button, the server refuses a weekly plan, and a [database rule](../supabase/migrations/20261222220000_online_booking_without_weekly.sql) refuses new weekly holds. Staff can still arrange longer stays at the desk.

## D-086 · Undo check-in

Let employees reverse an accidental check-in with [Undo check-in](../README.md#undo-check-in). The owner approved these rules on 2026-12-22. Before this, only checkout was possible, which closed the stay and lost the reservation.

Return a reservation to Reserved with its original arrival, driver and monthly start, and keep its payments. Cancel a walk-in or backdated check-in, because it has no earlier reservation. Require its payments to be refunded or corrected first under [D-031](#d-031--employee-permissions). Allow all approved employees on the Eastern day of entry, then managers and admins only. Refuse the undo after a later change to the stay, so newer dates, prices or spaces are never overwritten. Require a reason, confirmation and the current version of the stay.

A short pop-up after check-in was rejected because it misses mistakes noticed later. Reopening a checked-out stay was rejected because it doesn't restore the reservation. The [migration](../supabase/migrations/20261222230000_undo_checkin.sql) carries the rules, and the button stays hidden until it is applied.

## D-087 · Expired checkout retries

The [cleanup migration](../supabase/migrations/20261222230100_rotate_expired_booking_links.sql) gives each claimed link a five-minute retry delay so 25 unresolved orders cannot block newer links. A retry never extends a hold or proves cancellation. Keep uncertain orders available for payment review.

## D-088 · Wire transfers

Accept **Wire transfer** beside Cash, Zelle and Square. The owner asked for it on 2026-12-22. Treat it like Zelle: staff record it by hand, no fee is added, and refunds keep the same method. Give it its own line in Daily close and reports, extending the separate counts already kept for Zelle and Square. Bank details are not stored in the app or printed on invoices. Online booking still takes Square only.

The [migration](../supabase/migrations/20261222230300_wire_transfer.sql) must be applied before the app code. Pages opened earlier can still close a day that has no wires.

## D-089 · Square refund review

A refunded Square payment can still appear completed. Route a payment with refund activity to review before creating a stay. After confirmation, preserve the reservation and advance and flag new refund amounts for staff. Never issue money or change a customer balance from the notification alone. See [closing checks](online-booking.md#closing-checks) and the [Sandbox evidence](production.md#sandbox-payment-exceptions).

Tag new checkout payments with a fixed label so an early notification for an unattached order can retry. A missing link alone cannot release a hold early. Require the canceled order ID from the deletion response or verify the original order, location and canceled state at Square.

The [December 22 staff check](production.md#sandbox-staff-verification) verified that the fully refunded review payment with no advance contributed zero to Daily close. Keep unrelated Square activity separate when counting booking receipts.

## D-090 · Public reservation requests before launch

On December 22, 2026 the owner requested that both **Reserve space online** buttons be hidden until launch. Keep the existing Netlify request form available. Extend [D-085](#d-085--online-booking-without-weekly-stays) to the website's plan selector, public pricing and descriptions. Keep historical weekly reservations intact. Use the [website handoff](online-booking.md#website-handoff) to restore checkout links after approval.

## D-091 · Private Sandbox checkout

On December 22, 2026 the owner extended [D-090](#d-090--public-reservation-requests-before-launch) to bookmarked links. Redirect `/book` to the request form while in Sandbox. Require a current staging employee session for [private tests](online-booking.md#private-sandbox-checkout) and check it on every interactive API call. This covers previously opened forms and keeps credentials out of URLs. Keep the booking ledger isolated. Square notifications and the cleanup job retain their separate authentication so outstanding orders can finish or expire.

Changing the app route leaves existing Square payment links in effect until payment or cancellation. Check [active holds and outstanding links](online-booking.md#closing-checks) before changing environments. Keep live payments and email delivery off pending owner approval.

## D-092 · Cancellation letter

Let any approved employee send a **Cancellation letter** once a reservation is cancelled. The owner asked for it on 2026-12-22. It uses the same print, PDF, email draft, text and [link](#d-069--customer-document-links) options as other documents. Staff send it themselves; cancelling never contacts the customer automatically.

Keep the staff reason internal, because it is written for the change log. State payments and refunds as recorded and promise nothing about money still held, since cancellation and refund terms are not agreed yet. Leave out no-shows and undone walk-ins, which customers did not cancel. Write one letter per space for groups. The [migration](../supabase/migrations/20261222230400_cancellation_letter.sql) must be applied before the app code.

## D-093 · Release verification

Continue [private Sandbox testing](#d-091--private-sandbox-checkout) while the [launch review](production.md#december-22-launch-review) stays open. Test the actual container with checkout disabled and with fictional Sandbox settings. The employee project must match between the client bundle and the server at runtime. Exclude the demo API and all private settings from the build.

Preserve LF line endings for migration files. Several migrations compare function definitions with SQL text and a Windows checkout changed those comparisons. Include a desk request competing with online checkout and an independent check of the restored advance in the [local rehearsal](../tests/rehearsal.mjs). Repeat recovery on the intended hosted platform before launch.

## D-094 · Application isolation on the existing server

On December 22, 2026 the owner approved isolating GT Parking on the existing server to speed up deployment. This updates the hosting plan in [D-056](#d-056--staging-on-the-shared-host). Use a dedicated service account, separate build process, read-only releases, resource limits and a private scheduler. Keep the other website unchanged. Evaluate capacity, administrator access and the risk of a shared outage before deciding on the production host.

Keep [Sandbox private](#d-091--private-sandbox-checkout). Verify the candidate and the Apple Pay domain file before activation, retain the previous release and confirm the public request form afterward. Hosting approval does not authorize accepting money, sending confirmation emails or importing real records. See [current staging](production.md#current-staging-host).

## D-095 · Late and missing payment notices

Extend [D-083](#d-083--payment-review-fixes-and-hold-release) and [D-089](#d-089--square-refund-review) after a second review on December 22, 2026. Square may have taken money in each of these cases, so none may end without a stay or a staff note.

- A customer who returns from Square after the hold ended keeps seeing **Checking your payment** while the notice is late. The page previously offered **Start over**, which could lead to a second payment. If nothing arrives in about 3.5 minutes, it asks the customer to call the office.
- A notice that arrives after guest details were cleared goes to staff review. It previously failed on every attempt without telling staff.
- If cleanup finds a paid Square order with no verified notice ten minutes after the hold ended, it leaves one shift note. It does not confirm a stay or post an advance. The signed notification remains the only way to confirm.

The [migration](../supabase/migrations/20261222230500_unreported_online_payments.sql) must be applied before the app code. The [December 23 database check](production.md#december-23-booking-rehearsal) passed in Booking Test only among hosted projects. The [hosted Sandbox check](production.md#december-23-missing-payment-alert) confirmed one alert after the grace period. Keep the one-day guest retention for now.

## D-096 · Online change and refund terms

The owner set these terms on December 22, 2026. They settle the open policy questions in [D-078](#d-078--online-reservations).

- **Cancellations.** Ask customers to cancel at least 24 hours before arrival. This is a recommendation, not a cutoff. Staff decide each refund.
- **Early departures.** Staff usually refund a driver who leaves early and tells the office. The amount and approval stay at their discretion. Nothing is calculated or refunded automatically.
- **Tax.** For now, online prices include tax. Do not add tax at checkout. Replaced by [D-118](#d-118--online-prices-before-sales-tax).
- **Payment problems.** Any staff member can handle payment reviews and refunds. A Square refund must be issued in Square and recorded separately in GT Parking.
- **Confirmation.** Emails stay on hold until the business email is ready ([D-082](#d-082--booking-confirmation-emails)). The confirmation page asks customers to take a screenshot.

Show the terms before payment and require agreement. State that refunds are not guaranteed, so the page promises no more than the policy does.

## D-097 · Hosted staff app is live

On December 22, 2026 the owner confirmed that employees use the hosted staff app for real records and that nothing there may be deleted. This replaces the fictional-data assumption in [D-056](#d-056--staging-on-the-shared-host) and [D-094](#d-094--application-isolation-on-the-existing-server). Older notes that call it staging describe a live system.

- Never delete, reset, reseed or overwrite its records. Create no test records or test accounts there. This includes the signed-in part of [the private checkout check](../tests/private-booking.mjs) and [the staging test](../tests/staging.mjs).
- Before each migration or deploy, take and verify a [backup](../README.md#live-database-backup), rehearse on another database and get the owner's approval.
- Keep testing online payments in the separate booking Sandbox project.
- Live online bookings must use the same database as the staff app, so reservations appear there. Whether that stays the current project or a verified copy is **open**. Any move must preserve every record and keep the original.

## D-098 · Customer host and unpaid holds

Prepare book.gttruckparking.com on the existing host with checkout closed by default. Keep the request form in place. Extend [D-097](#d-097--hosted-staff-app-is-live) with [shared unpaid hold limits](online-booking.md#unpaid-hold-limits). Two per network and ten in total are proposed starting values pending owner review. Preparation grants no deployment or payment approval.

## D-099 · Custom daily rate

On December 23, 2026 the owner asked for custom parking amounts because demand is high, and chose an amount **per day** over one total for the stay. This extends [D-076](#d-076--card-fee-at-payment), which set a single $30 quote for new daily stays.

- Keep $30 as the default and add [Daily · Custom rate](../README.md#custom-daily-rate) wherever staff price a daily stay.
- Save it as a normal daily stay with its own rate, so date changes, extra days, invoices and reports need no separate rules.
- Let any approved employee set it, as with other agreed rates. Only a change to an existing stay needs a reason.
- Let the database check the rate and total. A request without a custom rate still costs $30, so open pages and online booking are unaffected. An app update that reaches staff before the database update is refused, never mispriced.
- Leave existing stays and online prices unchanged.
- Set no minimum or maximum. Whether to add one is an [open question](roadmap.md#open-questions-before-live-use).

The owner approved the [release](production.md#december-23-custom-rate-release) on December 23 under [D-097](#d-097--hosted-staff-app-is-live).

## D-100 · Square secrets on the server

On December 23, 2026 the owner chose to keep the Square Production secrets on the server in encrypted files, over entering them after each restart. The payment service can then restart without help.

- Accept the limits in the [storage review](production.md#december-23-credential-storage-review). A full disk copy or a server administrator could still read them.
- Finish the account access follow-ups before entering any secret.
- Keep provider backups and snapshots of this server off until their effect on the secrets is planned. A disk copy would hold the secrets and their key.
- After any suspected exposure, replace the secrets.
- This does not approve a deployment, checkout, the Production webhook or live payments.

## D-101 · Online bookings use the staff database

On December 23, 2026 the owner chose the current staff database for live online bookings, over a separate verified copy. Online reservations and the front desk then share the same spaces, so one space cannot be sold twice from two databases.

- The payment receiver gets one limited login that can only record a payment. See the [installation plan](receiver-installation.md#which-database).
- Every record stays under [D-097](#d-097--hosted-staff-app-is-live).
- This does not approve a live database change, checkout, the Production webhook or live payments.

## D-102 · Receiver alerts by email

On December 23, 2026 the owner chose email over a note in the staff app for alerts when the [payment receiver](receiver-installation.md#alerts) stops or keeps failing.

- Alerts must work before the Production webhook is enabled. They do not have to exist before the closed service is installed.
- An alert says only that the receiver needs attention. It carries no payment, customer or booking details.
- Customer confirmation emails and Postmark stay on hold under [D-082](#d-082--booking-confirmation-emails). This decision does not resume them.
- The owner chose [Healthchecks.io](receiver-installation.md#alerts) as the outside service that sends the alert. It also notices when the whole server is down.

## D-103 · Launch first, then keep testing

On December 23, 2026 the owner asked for the quickest route to online payments, with further testing after launch. Follow the [launch plan](online-launch.md).

- Before opening, keep the limited database login, a verified backup before each live change, one real payment with a refund, and a safe way to pause.
- Move the other open checks in the [launch review](production.md#december-22-launch-review) that the plan lists to after launch.
- This does not approve a live change, a real payment or opening checkout. Each still needs the owner's yes.

## D-104 · Limited login for the booking page

The public booking page signs in to the staff database with its own limited login instead of the full database key. It extends [D-101](#d-101--online-bookings-use-the-staff-database) and follows the [launch plan](online-launch.md).

- The login can check availability and manage holds and payment links. It cannot read a table.
- Only the [payment receiver](receiver-installation.md#stage-3-result) records payments. The booking page refuses payment notices.
- Live confirmation emails stay off in the code until [D-082](#d-082--booking-confirmation-emails) resumes. They need extra database access.
- A break-in to the page could still create or release holds, or send a customer to a wrong payment link. It could not list customers or mark a booking as paid.
- Applying the login to the staff database needs the owner's approval.

## D-105 · Online booking opened

The owner approved opening online booking to all customers on December 23, 2026, at $30 per day and $750 for the first month, tax included. It completes [D-103](#d-103--launch-first-then-keep-testing).

- The website links to it. The request form and phone number stay.
- Online customers can book any open space. Staff block spaces to keep them back. This needs [D-107](#d-107--block-spaces-reserved-later) for a space with a later reservation.
- Confirmation emails remain off under [D-082](#d-082--booking-confirmation-emails).
- The [step 4 result](online-launch.md#step-4-result) has the checks and how to pause.

## D-106 · Automatic daily backup

On December 24, 2026 the owner approved a [nightly backup](../README.md#automatic-daily-backup) of the live staff database on their own PC, with an encrypted copy in their existing OneDrive.

- **Why the PC.** The tested backup tool, database login, recovery key and OneDrive account were already there. A job on the shared server would put a powerful database login beside the public booking page, which [D-104](#d-104--limited-login-for-the-booking-page) avoids. Supabase's paid plan costs [$25 a month](https://supabase.com/pricing), keeps [seven days](https://supabase.com/docs/guides/platform/backups) and does not test a restore.
- **Accepted limit.** The PC must be on and signed in. A missed night raises an alert.
- **Every copy is kept.** They are small. Review this yearly, or if the size becomes a problem.
- **Alerts go by email** through Healthchecks.io, as in [D-102](#d-102--receiver-alerts-by-email).
- OneDrive can sync a deletion. An occasional offline copy is still worthwhile.
- This covers the database only. A [whole-server backup](#d-100--square-secrets-on-the-server) and a hosted recovery rehearsal remain open.

## D-107 · Block spaces reserved later

On December 24, 2026 the owner asked to block spaces that are open now. Nearly every space has a stay or a later reservation, and the old rule refused all of them.

- Staff can [block a space](../README.md#block-a-space) when no truck is on it and nothing is due today.
- Later reservations stay as they are. The app shows the next arrival date and asks staff to reopen the space before then. Check-in is refused while it is blocked.
- A parked truck, a stay due today and a late arrival still stop a block. So does a customer paying for that space online, for up to 15 minutes.
- Repair holds in Maintenance keep their stricter rule.
- The live database change and app release need the owner's approval.

## D-108 · Temporary online day rate

On December 24, 2026 the owner set the online daily price to $100 for now. It replaces the $30 daily price in [D-105](#d-105--online-booking-opened) until the owner asks for it back. Nothing changes it back automatically.

- The $750 monthly price and the $30 front desk rate stay.
- A booking keeps the daily rate it was sold at, also when staff change its dates.
- A customer with the old price on screen is asked to check the new one before paying.

## D-109 · Check before offering payment

Extend [D-083](#d-083--payment-review-fixes-and-hold-release) after a review of the open booking page on December 24, 2026.

- **Payment button.** A customer returning to an unfinished checkout first sees **Checking your payment**. **Continue to payment** appears only after a check says the booking is unpaid. If checks fail, the page keeps trying and asks a customer who already paid to call. Pressing Back from Square checks again.
- **Interrupted checkout.** The page saves its random lookup token before asking for a hold, not after Square replies. After a reload it finds the hold and offers **Start over**, which releases it. If no hold is found after three checks, the customer returns to the dates.
- **Limits.** The token stays in that tab. Closing the tab still leaves the hold until its 15 minutes end. A payment notice that is still on its way can show as unpaid for a moment, but Square accepts [one payment per link](https://developer.squareup.com/docs/checkout-api/common-pitfalls).
- This changes the booking page only, with no database change.
- **Live since December 24, 2026** (07:40 UTC, commit 3323332) with owner approval. A [live backup](../README.md#live-database-backup) passed its restore test first. No checkout was open during the switch. Both fixes passed on the live page at phone and desktop widths with simulated replies, so nothing was held or paid.

## D-110 · Email the owner about new online bookings

On December 24, 2026 the owner asked for an email for each new paid online booking. Until now a booking only appeared in the staff app, and [shift notes](../README.md#online-reservations) cover problems only.

- This resumes Postmark for [owner alerts](online-booking.md#new-booking-alerts) only. Customer confirmation emails stay on hold under [D-082](#d-082--booking-confirmation-emails), with their migration unapplied.
- The alert names no customer, because it passes through an outside email service and is requested by the public booking page's login.
- That login gains three alert operations and still reaches one function and no table. This extends [D-104](#d-104--limited-login-for-the-booking-page).
- A failed alert never affects a booking. After six tries it leaves a shift note.
- The Postmark account, live database change and release each need the owner's approval.

## D-111 · Phone-first payment page

On December 24, 2026 the owner asked for a premium design for the online payment area, built for phones first because most customers book on one.

- **Price before payment.** On a phone, the dates and total sit above the driver form and the price is on the payment button. They used to come after it.
- **Confirmation as a pass.** The confirmation number, dates, address and amount paid fit one phone screenshot, because customers get no email ([D-096](#d-096--online-change-and-refund-terms)). A directions link opens Google Maps in a new tab.
- **Brand.** Keep the navy, amber and truck drawing, and use the blue from gttruckparking.com for actions. Use the phone's own font. A web font would slow the page on weak signal, and its security policy allows fonts only from the site itself.
- **Unchanged.** Prices, holds, refund terms, payment checks and the Square handoff. Square's own checkout page is styled in the Square account, not here.
- **Live since December 24, 2026** (07:54 UTC) with owner approval. The release is the previous live commit 3323332 plus the four page files from 900ade8. It leaves out the [new booking alert](#d-110--email-the-owner-about-new-online-bookings), which still needs its own approval. A [live backup](../README.md#live-database-backup) passed its restore test first and no checkout was open. The live page was checked at phone and desktop widths with real availability and simulated payment replies, so nothing was held or paid. The owner reviewed the live page afterward and approved it.

## D-112 · Third-party site payments

On December 24, 2026 the owner explained that another company lists the lot, takes payment on its own site and pays GT Parking later. They asked to log those payments separately and chose a label only.

- **Recording.** Add **[Third-party site](../README.md#third-party-site-payments)** as a payment method with no fee. Staff enter the full price the driver paid, so the balance clears. Refunds keep the method.
- **Reports.** It has its own line and counts in receipts and net cash on the day it is recorded. Net cash can therefore include money the site has not paid yet.
- **Daily close.** Staff count money in hand, so these receipts are shown but not counted, and never reopen a closed day. This narrows [D-027](#d-027--shared-daily-close).
- **Not chosen.** Tracking payouts and what the site still owes would add a step for staff. The owner checks payouts outside the app.
- Payments already recorded stay as they are.
- **[Live since December 24, 2026](production.md#december-24-third-party-site-release)** with owner approval, as the only change in that release. [D-107](#d-107--block-spaces-reserved-later) and [D-110](#d-110--email-the-owner-about-new-online-bookings) still wait for theirs.

## D-113 · Show the paid amount when refunding

On December 24, 2026 the owner asked to see the recorded payment while entering a refund or reversal, without looking it up on the invoice.

- Show the paid, returned and remaining amounts on [the receipt and both forms](../README.md#refunds-and-corrections). They are per receipt, because each refund is recorded against one receipt and keeps its method.
- Leave the amount blank and offer **Use full amount**. Filling it in automatically could turn a partial refund into a full one by accident.
- Hide both actions when nothing is left. The database limit and the roles in [D-031](#d-031--employee-permissions) are unchanged, and no database update is needed.
- **[Live since December 24, 2026](production.md#december-24-refund-amounts-release)** with owner approval, as the only change in that release. [D-107](#d-107--block-spaces-reserved-later) and [D-110](#d-110--email-the-owner-about-new-online-bookings) still wait for theirs.

## D-114 · Keep the screen through a lost connection

On December 24, 2026 an audit showed that one failed 30-second refresh closed the whole staff screen and lost a half-entered payment. On the hosted app, a tap or returning to the tab while offline also signed the employee out. The owner asked for a fix.

- **Lost connection.** No reply, a server fault or too many requests keeps the last data, the open form and the sign-in. A [notice](../README.md#if-the-connection-drops) shows when the lot was last updated, on the page and inside the open panel. The page retries every 30 seconds and when the device comes back online.
- **Refusal.** An expired session or removed access still closes the lot at once. This keeps [D-031](#d-031--employee-permissions) unchanged. The 45-minute and 12-hour limits keep running while offline, and the server checks access again on every request.
- **Accepted limit.** Data already on screen can stay there during an outage, until a sign-in limit ends or the server replies.
- **Saving.** A save with no reply may already be recorded, so the message asks staff to check first. Edits to a stay that changed in the meantime are still refused, as before.
- Text typed into a payment or edit is still lost after a reload or sign-out, as set by [D-062](#d-062--resuming-work-after-a-reload-or-sign-out).
- The desktop trial still locks if its local server stops answering.
- No database change. **Not live.** A release needs the owner's approval.

## D-115 · Online daily rate

The owner changed new online bookings from $100 to $50 per day, replacing [D-108](#d-108--temporary-online-day-rate). Monthly parking remains $750 and the desk rate stays $30 per day.

## D-116 · Restart a stalled OneDrive

On December 25, 2026 the owner asked to fix the failed [daily backup](../README.md#automatic-daily-backup) alerts. This extends [D-106](#d-106--automatic-daily-backup).

- **Cause.** On December 24 OneDrive stayed open but stopped uploading at about 3:45 AM, during heavy syncing of this project's temporary build files. The 9 PM encrypted copy waited until OneDrive was restarted that night. The build files are the likely trigger, not proven.
- **Fix.** After five minutes without an upload, the backup asks OneDrive to close, ends it only if it is stuck after 30 seconds, and opens it again. It then waits up to 20 more minutes before it reports a failure. No file is deleted.
- **Limit.** This recovers from a stall but does not prevent one. Moving the project folder out of OneDrive is still an [open question](roadmap.md#open-questions-before-live-use).

## D-117 · Back up while employees work

On December 25, 2026 the 9 PM [daily backup](../README.md#automatic-daily-backup) failed all three tries with **Records changed during the backup**. This is part of the owner's request to fix the failed backups and extends [D-106](#d-106--automatic-daily-backup).

- **Cause.** The backup read the records in steps over about 25 seconds and stopped if anything differed at the end. Every employee action updates a last-active time, so normal use of the app was enough.
- **Change.** All rows, their fingerprints and the number sequences are now read in one read-only statement, which shows a single moment. The comparison at the end is gone because nothing can change within that moment. The restore test still compares every row.
- **Limit.** Sign-in accounts and the database's structure are read separately, seconds apart. If one changes in between, the restore test can fail and the backup tries again. Do not change the database while a backup runs.

## D-118 · Online prices before sales tax

On December 26, 2026 the owner asked to set prices without sales tax. This replaces the tax rule in [D-096](#d-096--online-change-and-refund-terms) for online booking. The rates stay $50 per day and $750 per month, and tax is added at checkout.

- **Rate.** Pompano Beach is in Broward County. Parking lot rentals owe [6% state tax](https://www.flsenate.gov/Laws/Statutes/2026/212.03) plus the county surtax. That is 7% through December 31, 2026. A new 0.25% county surtax makes it [7.25% from January 1, 2027](https://floridarevenue.com/Forms_library/current/dr15dss_27.pdf). The page switches by itself.
- **Which date counts.** The Eastern payment date sets the rate, even for a later stay. The sources reviewed do not cover parking prepaid across a rate change. Confirm this with the accountant.
- **Rounding.** Tax is rounded for each day, which [state law allows](https://www.flsenate.gov/Laws/Statutes/2026/212.12). From January 1 a long stay can come out up to 15 cents above tax worked out on the whole amount. This avoids changing the live database.
- **Shown to the customer.** The summary and the Square item name [state the tax separately](https://www.flsenate.gov/Laws/Statutes/2026/212.07).
- **Staff app.** The stay records one amount with tax, so a $50 day appears as $53.50 per day and extra days use that rate. The tax is not stored separately. Whether desk prices include tax is still an [open question](roadmap.md#open-questions-before-live-use).
- **[Live since December 26, 2026](production.md#december-26-sales-tax-release)** with owner approval, as the only change in that release. [D-110](#d-110--email-the-owner-about-new-online-bookings) still waits for its own.

## D-119 · Online daily price

On December 26, 2026 the owner set the website and online booking rate to $40 per day, replacing [D-115](#d-115--online-daily-rate). Keep [D-118](#d-118--online-prices-before-sales-tax) tax treatment and $750 monthly pricing. Existing agreements and desk rates are unchanged.

## D-120 � Closed stay cancellation

Extend cancellation to closed non-lease stays for managers and admins so training entries can be corrected after checkout. Keep the existing revision and reason checks and handle refunds separately.

## D-121 - Employee contributions

Group by actor ID across all activity pages. Access changes belong to the acting employee. Use the payment ledger for money and show separate counts for each logged action. Counts describe workload and do not measure quality. Keep the existing supervisor activity permissions and limit the new report interface to admins.

## D-122 - Operational reports

Use existing staff records with no database change. Shift boundaries are adjustable because the app has no saved shift roster. Use checked-in stays for repeat business and latest assignments for current workload. Keep staff releases based on the active staff build.

## D-123 - Customer consolidation

Allow admins and managers to review and confirm same-type merges and selective company transfers inside the existing authenticated parking transaction. Keep customer IDs distinct when linking a company. Use current snapshots and explicit confirmations. Invalidate old live document links when the billing identity changes. Preserve payment rows and record changes in customer history. Never infer authorization from a matching phone or name.

## D-124 - Combined invoices

The selected paying profile supplies the bill-to address. Only selected stays and billing periods contribute to the combined net balance, including credits. Use the existing PDF and draft delivery helpers. Keep shared links scoped to their original documents. No profile merge, company transfer or database migration is needed for the invoice calculation.

## D-125 - Combined payments

Save the payer and billing periods as an activity event. Use the normal lot lock and payment path to recheck the selected balances and commit the complete allocation together. Use integer cents with largest remainders, reject stale allocations, and return the recorded result for a retry with the same request ID. The combined event references the individual receipts and never adds a second ledger total.
