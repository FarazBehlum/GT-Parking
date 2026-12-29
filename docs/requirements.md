# Employee workflows


**Open layout question.** Confirm which space numbers belong between the workshop and office before changing assignments or capacity.

- R-001. Show 130 unique numbered spaces with relative, admin-editable positions. Match the preliminary lot sketch and label the lower-right building as the office. Place 117–123 and 124–130 in two left-to-right rows in front of the office, with 117–123 closer to it. Confirm positions on site before relying on them.
- R-002. Separate reservations from parked trucks. Support walk-ins, moves, extensions, cancellations, blocking and explicit checkout. One active truck per bay, even after expected departure.
- R-003. Reuse customers, companies, contacts and vehicles. Keep walk-in details optional beyond the customer name and payment terms.
- R-004. Track agreed amounts independently of individual receipts. Preserve admin and manager adjustment reasons and employee attribution. Report net cash, balances, occupancy and departures separately.
- R-005. Restrict database access to approved employees. Keep private exports outside version control. Reconcile source keys before importing.
- R-006. Keep gate access and reminders outside the initial release. R-096 adds a separate opt-in path for online Square payments. Future workers can consume audited events using an idempotent event ID. Reconcile provider references before adding automated receipts.

- R-007. Provide a separate Availability screen. Only show spaces free for the entire requested stay. Hide new booking actions on assigned map spaces and show arrival and departure dates.
- R-008. Today opens a walk-in search through today by default. Scheduled arrival accepts reservations starting today or later. Require dates only and hold each space through its departure date unless checked out earlier.

- R-009. Give employees searchable Front desk lists for outstanding arrivals, departures remaining today and overdue parked trucks. Open the existing stay from each list and link to Availability for new bookings.

- R-010. Quote one $30 daily parking rate for new bookings. Select the actual payment method at collection. Use the difference between Eastern departure and arrival dates with a one-day minimum. Support negotiated monthly prices and deferred walk-in pricing.
- R-011. Print a customer confirmation with the rate and agreed amount. Show recorded transactions and the remaining balance on receipts. Omit staff notes and distinguish unpaid bookings.

- R-012. Let staff select a customer or stay and preview a branded invoice, receipt or confirmation. Support printing, PDF download, an unsent email with a PDF attachment and device sharing. Exclude internal notes and unrelated customers.

- R-013. Show parking and due dates without clock times on invoices, receipts and confirmations. Keep actual event timestamps for operations and payment history.

- R-014. Prepare editable invoice, receipt and confirmation text summaries using one verified phone number. Keep sending under staff control. Offer copying and separate PDF sharing.

- R-015. Edit reservation dates in place, or only departure after check-in. Preview the revised price and balance. Preserve the space, customer, payment history and reservation number. Reject conflicts, stale edits and reductions below net payments.

- R-016. Give each stay a unique, stable confirmation number. Use the same number in customer documents and staff views. Support exact lookup across dates and statuses while preserving short space-number searches.
- R-017. Show a calendar of all numbered spaces and the selected dates. Let staff open stays and start bookings from available dates, preserving full-range conflict checks.
- R-018. Let employees edit customer and vehicle assignments, payment terms, notes and the agreed rate on live stays. Require a rate-change reason, preserve payments and reject stale changes. Edit shared profiles separately.
- R-019. Show an employee-only change log for each reservation. Include actor, Eastern timestamp, changed fields, reasons and payment activity. Preserve the log after checkout or cancellation.

- R-020. Combine company balances across vehicles. Keep one invoice per stay and show unpriced stays separately.
- R-021. Require an authorized company driver for each check-in, including walk-ins. Any approved employee may add or revoke authorization after confirming with the company.
- R-022. Reserve multiple available spaces together for one company. Issue a separate confirmation per space and save none if any space conflicts.

- R-023. Draw the wall separating 112 from 113–116 and show Entrance 2 left of 105. Keep Entrance 1 beside 113–116 and mark the gate above 113 and 117. Show the second gate across the Entrance 2 lane. Provide map shortcuts for both entrances.

- R-024. Include the office email and phone on invoices, receipts, confirmations and customer email and text drafts. Keep customer recipient fields separate.

- R-025. Keep the map compact with a straight lane from Entrance 2 and readable parking status symbols in the bottom row. Preserve the 130 space numbers and saved positions.

- R-026. Use the available desktop map width for larger markers and labels. Fit all 130 spaces without scrolling at 1920 × 945. Keep phone zoom and list access.

- R-027. Allow manual no-shows from the Eastern arrival date onward. Require a reason, release inventory, retain payments and record the employee and time.
- R-028. Queue waiting requests without allocating a space. Transfer details to Availability. Prevent two bookings from consuming one request.
- R-029. Warn staff about duplicate phone numbers, truck plates and overlapping reservations. Offer reuse in the individual booking form.
- R-030. Show staff a recent activity list and shared handover notes with author, time and explicit completion.

- R-031. Track monthly agreements, outstanding balances and upcoming dates. Confirm each renewal manually with an optional reasoned rate change and conflict checks.
- R-032. Issue one invoice per month under the same confirmation. Keep payments and adjustments on their invoice. Use the original monthly anniversary with a short-month fallback.
- R-033. Hold a specific space through a fixed-term lease for a single amount. Skip arrival, visit and no-show workflows. Allow any approved employee to end a lease early with a reason and a logged release.

- R-034. Show a required person name and optional company name on reservations and customer documents. Allow searches by either name. Keep driver authorization separate from the booking contact.

- R-035. Apply advances to parking once and save up to three tender entries together. Keep the agreed rate, employee, payment references and invoice allocation. Preview extra daily charges before staff save date changes.
- R-036. Reconcile one shared Eastern day by method using signed receipts. Require an explanation for differences and another count after late entries. Retain prior counts.
- R-037. Track outstanding invoices across open and closed stays. Show monthly deadlines, exclude cancelled and unpriced stays from amounts due, and support manual drafts and filtered customer statements.

- R-038. Support shared lot inspections by walk and manual camera review. Store the expected assignment, observation, employee, timestamp and optional vehicle identifier, note and photo. Prevent duplicate checks and reject stale assignments.
- R-039. Keep temporarily absent trucks and empty leased spaces held without discrepancies. Preserve the original observation and record resolution details separately. Require a reason for skipped spaces and carry unresolved issues across rounds.

- R-040. Record incidents and repairs at numbered spaces or shared areas. Link stays, inspection observations and related repairs. Allow approved employees to view notes, photos, status, assignment and dated resolution history.
- R-041. Support urgent and overdue work, follow-up dates, documented updates and reopening. Reject stale updates.
- R-042. Block a free space for a repair only by explicit employee choice. Require a verified repair and resolution to reopen it. Protect existing assignments and unrelated blocks.

- R-043. Show agreed charges and net receipts side by side by month and space. Include expenses, net cash, receipt methods and private CSV exports. Preserve original payment attribution for adjustments.
- R-044. Show checked-in and leased utilization separately. Account for moves, early lease releases, daylight saving changes and partial periods. Link space activity to confirmations.
- R-045. Break current outstanding balances down by invoice age, with access to each stay and a count of unpriced stays.

- R-046. Enforce [role permissions](../README.md#employee-access-and-activity) in the database and interface. All approved employees retain daily close, Reports and CSV access. Managers and admins can correct and refund payments.
- R-047. Allow admins to grant, edit, disable and restore employee access with a recorded reason. Reject stale changes, uninvited IDs and self-edits.
- R-048. Provide managers and admins with paginated activity by employee, category and date. Preserve access history for admins and keep access-change details out of routine front desk activity.

- R-049. Disable public signup in staging. Test employee permissions using independent sessions, including an account with disabled access.
- R-050. Keep migration review files private. Trace each candidate to the source export and row, hold uncertain matches and prevent running totals from becoming receipts.

- R-051. Retain one confirmation per stay across space changes. Hold ambiguous legacy identities and reconcile opening balances independently of duplicate receipt candidates.

- R-052. Preserve original dates and distinguish proposed corrections from confirmed dates. Keep missing prices separate from zero balances and proposed renewal rates separate from paid terms.

- R-053. Apply approved historical date corrections only to a new private export copy. Trace each change to its source cell and verify unrelated values remain unchanged.

- R-054. Keep a monthly shortfall open until covered. A discount must record its amount, reason, employee and timestamp without increasing receipts.

- R-055. Support [invoice discounts](../README.md#apply-discount) and full reversals for all approved employees. Preserve the original charge, monthly rate, receipt totals and audit trail. Reduce outstanding amounts and reported charges only for the selected invoice.

- R-056. Recheck elapsed 24-hour periods at checkout. Require confirmation of additional daily charges, reject stale approvals, preserve discounts and record changes without collecting a payment automatically.

- R-057. Restrict the [Migration Center](../README.md#migration-center) to admins. Review all 130 physical spaces with optional plates, temporary absence, discrepancy notes, progress and resumable local files. Keep review decisions separate from operational records.

- R-058. Suggest duplicate identities without automatic merges. Admins verify and explain each customer link while preserving separate reservations.
- R-059. Match positive historical receipts to verified stays or reservations. Require reasons for manual matches, holds and duplicate exclusions. Count each matched row once and preserve prior decisions in the [private review](import.md#customers-and-historical-payments).

- R-060. Consolidate approved, unresolved, pending and excluded review items with links to supporting evidence. Validate reviewed opening balances independently of matched receipts. Show missing inputs and credits explicitly. Keep the [dashboard](import.md#readiness-dashboard) admin-only and local.

- R-061. Default to Live. Keep the [custom date and Live controls](decisions.md#d-043--compact-map-controls) beside Status. Support read-only [lot views](../README.md#parking-map) for any selected day, including today. Keep the map, filters, large-touch list, read-only details and daily counts consistent.

- R-062. Split reviewed opening debt and credits by [folio approval](decisions.md#d-044--opening-folio-checks). Show discrepancies, discount documentation and links to supporting records. Keep unreviewed amounts out of totals.

- R-063. Support scheduled and manual encrypted [trial backups](../README.md#private-trial-recovery), timestamped history and verification. Restore only to new folders. Preserve the original database and newer snapshots.

- R-064. Include new trial stays and expenses by default. Let admins exclude or reinstate test transactions in [financial reports](../README.md#private-trial-financial-reports), protect closed days and preserve all original operational records.

- R-065. Require [individual trial sign-in](../README.md#private-trial-employee-access) before reads and writes, enforce role checks and record the signed-in actor. Invalidate sessions on access changes and after 45 idle minutes. Preserve existing operational records and historical identities.

- R-066. Preserve local backups and create [portable encrypted snapshots](../README.md#portable-onedrive-backups) for the designated OneDrive account. Keep the recovery secret separate, distinguish local verification from cloud sync and restore only to a separate folder.

- R-067. Keep the most frequent [shift tasks](../README.md#shift-navigation) directly accessible for staff and managers. Group secondary pages, keep the full admin menu and support keyboard and touch access without changing role permissions.

- R-068. Require a verified second factor only for hosted administrators before loading operational data. Apply employee status and session expiry checks on every hosted business request. Background polling must not extend a session.
- R-069. Limit incoming photo and receipt formats and sizes, remove source metadata on upload, and preserve existing evidence. Verify independent encrypted recovery copies without overwriting prior copies.

- R-070. Every approved role can [correct a customer](../README.md#customer-corrections) from the directory or a stay. Record the employee, timestamp and field changes automatically, including for customers without stays. Reject stale updates.
- R-071. Isolate staging from other services. Deploy application code separately from data migrations, keep the demo and private files out of the hosted build, and preserve existing DNS records.

- R-072. Run fictional browser workflows only against a dedicated test server. Exercise the complete migration sequence in access and recovery checks.

- R-073. Restrict [backdated checkout](../README.md#backdated-checkout) to admins and managers. Validate the actual departure against check-in and current time, require a reason and confirmed current preview, preserve receipts, and audit both times.

- R-074. Restore an active employee session when the same tab reloads. Check the session and employee access before opening the workspace. Reloading must not extend the 45-minute idle limit.

- R-075. Keep every deployment out of search results. Let keyboard users skip the header and navigation on each page. Keep space status colors visible during pointer and keyboard interaction.

- R-076. Keep map status colors distinguishable for color-blind viewers and pair each with a symbol. Filled spaces keep at least 4.5:1 text contrast.

- R-077. Let staff email the selected invoice, receipt or confirmation in one step. Validate the recipient and document, show who received it and when, and record the send in team activity. Deliver nothing outside a configured email service.

- R-078. Warn employees at least five minutes before an automatic sign-out or lock and let them extend an idle session. Keep the warning usable by keyboard and on phones.

- R-079. After a reload or a new sign-in by the same employee on the same tab, reopen the page and panel they had open and any unfinished new booking, customer, vehicle, contact or expense. Never restore older values into a form that edits an existing record, never reopen a save that may already be recorded, and clear saved entries on sign-out.

- R-080. Offer the main actions for a parked truck or a reservation due today directly in the space summary, with the same conditions as the stay panel.

- R-081. Let an inspection round mark all unchecked spaces with no vehicle on record empty in one confirmed step. Exclude checked-in and leased spaces, save all or none, and refuse the step if any listed assignment changed.

- R-082. Let employees download the performance report for the selected dates as a printable PDF that matches the figures on the Reports page and the customer document style.

- R-083. Keep customer PDF previews and downloads, and the performance report PDF, available in an open tab after the server deploys a new version.

- R-084. Calculate payment shares from incoming payments. Show adjustments and net receipts by method. Keep date errors visible and provide filtered space and outstanding invoice PDFs with the same rows as the screen.

- R-085. Only an admin can permanently delete another employee and login after confirming the account and giving a reason. Protect linked transactions and work records, reject stale requests, and record the deletion in access history.

- R-086. Let staff lease two or more spaces to one company in one step, with one agreed full amount per space and the payment timing. Save every space or none, and keep each space a normal lease afterward.

- R-087. Offer one invoice and one confirmation for all current spaces booked together, listing each space and totalling charges, discounts, payments and balance. Keep receipts and payment entry per space and leave single-stay documents unchanged.

- R-088. Let staff send any customer a link to an invoice, receipt or confirmation that opens without an account, shows the current version and supports download and print. Links expire after 30 days, can be turned off, show when they were opened and expose only the document’s own fields.

- R-089. Let Front desk show arrivals and departures for any chosen day, with a one-step return to today. Keep today’s work queue unchanged, show arrival and departure times for earlier days and keep the chosen day while a stay is open.

- R-090. Let staff add a charge for an extra service to a stay, with a note of what it is for, and show it as its own line with the parking charge on the customer's invoice, receipt, confirmation and link. Include it in the balance due and payments, require a reason to remove it and keep a paid charge until it is refunded.

- R-091. Let Front desk list everyone checked in right now, with when each truck came in and is due out, beside arrivals and departures.

- R-092. Let staff copy an invoice, receipt or confirmation to the clipboard as a picture, or download it as a JPG, beside the PDF options, so it can be pasted or attached in a text.

- R-093. Let admins and managers [check in an already parked vehicle](../README.md#backdated-check-in) with its original arrival, current charges, prior receipts and balance. Preserve monthly anniversaries and receipt dates. Require a reason and confirmation. Reject conflicting stays and invalid receipts together.

- R-094. Calculate a separate [5% card processing fee](../README.md#card-processing-fee) on the entered base payment only when explicitly selected. Show the total and processor warning, require confirmation and save the charge and receipt together. Keep existing quotes, net balances and monthly invoice allocation intact. Reverse fees proportionally with refunds or corrections.

- R-095. For [split payments](../README.md#card-processing-fee), calculate and round the fee only on each receipt marked for the credit fee. Preview the card amount and total, clear confirmation after changes, save all parts together and keep each fee tied to its receipt for adjustments.

- R-096. Offer [online reservations](../README.md#online-reservations) at [$40 daily](decisions.md#d-119--online-daily-price) and $750 monthly before tax (weekly removed by R-102). Automatically hold any available unblocked numbered space for the full stay during checkout. Require the full amount up front through Square without a separate manual card fee. Confirm a paid PMS reservation once per verified payment. Route late or mismatched payments to staff review. Keep preview and test payments separate from real bookings.

- R-097. Allow [Square webhook registration](online-booking.md#register-the-notification-url) before the signing key is available. Connectivity checks must have no side effects. Keep rejecting unverified payment events and disabled checkout requests.

- R-098. Verify both signed Square Sandbox payment events independently of live inventory and customer checkout. Offer [Apple Pay](online-booking.md#apple-pay) alongside cards through Square on eligible devices, with identical rates and no manual fee.

- R-099. Let an invited tester complete an [iPhone booking](online-booking.md#iphone-wallet-test) in Safari with Square Sandbox and Apple Pay. Keep both the Apple Pay path and the optional test card isolated from real inventory and money. Preserve the public preview and request form.

- R-100. Email each online customer a [confirmation](online-booking.md#confirmation-emails) once Square payment is verified. Include the confirmation number, dates, plan, plate, amount paid and office contact details. Send exactly one email per confirmed stay, none for payments in staff review, and retry without delaying payment handling. Record sends in team activity and tell staff in shift notes when an email cannot be delivered.

- R-101. Confirm an online payment made before its hold expired, even when Square's notification arrives later, if the space is still free. Send a second payment on a paid order to staff review once without affecting the stay. Tell customers the cause and next step for duplicate, changed, expired and repriced checkouts. Let a customer who left Square unpaid continue to the same payment link or release the hold and start again.

- R-102. Offer only daily and monthly stays online ([D-085](decisions.md#d-085--online-booking-without-weekly-stays)). Refuse a weekly plan in the booking form, on the server and in the database.

- R-103. Let employees [undo an accidental check-in](../README.md#undo-check-in) with a reason and confirmation ([D-086](decisions.md#d-086--undo-check-in)). Restore a reservation with its original arrival and payments. Cancel an unpaid walk-in and reopen its space. Limit staff to the day of entry. Refuse if the stay changed after check-in, and keep both actions in the change log.
- R-104. Keep processing expired links when earlier cancellations fail. Check each confirmed online booking against one matching Square advance at the full price. Verify the advance appears once in the folio, receipts and Daily close for the Eastern payment day. See [closing checks](online-booking.md#closing-checks) and the [staff screen rehearsal](online-booking.md#staff-screen-rehearsal).
- R-105. Record [wire transfers](../README.md#card-processing-fee) without a fee, alone or in a split payment, including on backdated check-ins ([D-088](decisions.md#d-088--wire-transfers)). Count them separately in Daily close and reports.
- R-106. Require [staff review of Square refund activity](decisions.md#d-089--square-refund-review) before confirming an affected payment. Preserve existing stays and advances. Verify the original canceled order and location when a link has disappeared. Distinguish unresolved notes from historical reviews.
- R-107. Keep the public [request form](https://gttruckparking.com/#reserve) available for daily and monthly parking. Hide both online checkout buttons during Sandbox testing and remove weekly pricing and plan choices from the public website ([D-090](decisions.md#d-090--public-reservation-requests-before-launch)). The checkout buttons returned when [online booking opened](decisions.md#d-105--online-booking-opened). The request form stays.
- R-108. Keep [Sandbox checkout private](decisions.md#d-091--private-sandbox-checkout). Redirect the public booking URL to the request form. Require an active employee session for Sandbox availability, checkout, status and cancellation, including returns from Square. Preserve signed notifications and scheduled cleanup. Report active holds and unresolved expired payment links separately from receipts.
- R-109. Let staff send a [cancellation letter](../README.md#cancellation-letter) for a cancelled reservation by print, PDF, email draft, text or link ([D-092](decisions.md#d-092--cancellation-letter)). Show the cancellation date and recorded payments. Never show the staff reason.
- R-110. [Verify the release image and recovery](decisions.md#d-093--release-verification). Check both booking modes, employee access, the document page and absence of the demo API. Demonstrate that a desk booking cannot take a held space and a restored advance still reconciles.
- R-111. [Isolate GT Parking on the existing host](decisions.md#d-094--application-isolation-on-the-existing-server). Keep the service separate from the other website, cap resource use and run a single cleanup scheduler. Verify the Apple Pay domain file, private checkout, sign-out and public request path after deployment. Keep a tested previous release available.
- R-112. [Account for every payment Square takes](decisions.md#d-095--late-and-missing-payment-notices). Never offer a restart to a customer returning from Square while the notice is late. Send a notice received after guest details are cleared to staff review. Leave one shift note when Square shows a paid order without a verified notice.
- R-113. Show the [change and refund terms](decisions.md#d-096--online-change-and-refund-terms) and the total with sales tax on its own line ([D-118](decisions.md#d-118--online-prices-before-sales-tax)) before online payment, and require agreement. Ask customers to take a screenshot of their confirmation while emails are on hold.
- R-114. Protect the [live staff records](decisions.md#d-097--hosted-staff-app-is-live). Never delete or overwrite them, keep tests elsewhere, and verify a backup and the owner's approval before each hosted change. Rehearse booking changes on a [disposable restore](production.md#december-23-booking-rehearsal) and compare all original application records. Show live online reservations in the same staff app.

- R-115. [Limit unpaid holds](online-booking.md#unpaid-hold-limits) across all booking processes. Count retries only once, release capacity after expiry or cancellation and keep the [customer host](online-booking.md#customer-booking-host) separate from employee and Sandbox routes.

- R-116. Let any approved employee agree a [custom amount per day](decisions.md#d-099--custom-daily-rate) on new, group, backdated and later-priced daily stays, or on an existing stay with a reason. Show the days, rate and total before saving. Use the stay's own rate for date changes, extra days and customer documents. Keep $30 as the default and leave online prices unchanged.

- R-117. [Back up the live staff database every day](../README.md#automatic-daily-backup) without staff help. Count a backup only after its restore test passes. Keep an encrypted copy off the PC and email the owner when a backup fails or is missed. Never delete backups automatically.
- R-118. Let staff [block a space](../README.md#block-a-space) that is open now even when it is reserved for a later day. Show the next arrival date, keep the reservation, and refuse while a truck, a stay due today or an online payment uses the space.
- R-119. On an unfinished online checkout, offer payment only after the system confirms the booking is unpaid. Let a customer whose checkout was interrupted by a reload release the hold and start again in the same tab ([D-109](decisions.md#d-109--check-before-offering-payment)). Extends R-101.
- R-120. Email the owner once for each new paid online booking with its confirmation number, space, plan, dates and amount, and no customer details. A failed alert must not affect the booking and must leave a shift note after its last try ([D-110](decisions.md#d-110--email-the-owner-about-new-online-bookings)).
- R-121. Design online booking and payment for phones first. Show the dates and total before the payment button, and fit the confirmation number, dates and amount paid in one phone screenshot ([D-111](decisions.md#d-111--phone-first-payment-page)).
- R-122. Record payments made on [another company's site](../README.md#third-party-site-payments) under their own method, without a fee ([D-112](decisions.md#d-112--third-party-site-payments)). Show them separately in payments and reports, and leave them out of the Daily close count.
- R-123. Show the amount paid, already returned and left on the receipt while recording a [refund or correction](../README.md#refunds-and-corrections), and offer the full remaining amount in one step ([D-113](decisions.md#d-113--show-the-paid-amount-when-refunding)).
- R-124. Keep the staff screen, open form and sign-in through a [lost connection](../README.md#if-the-connection-drops). Show when the lot was last updated, retry automatically and offer **Try again**. Close the lot only when the server refuses access or a sign-in limit ends. Say when a save may already be recorded ([D-114](decisions.md#d-114--keep-the-screen-through-a-lost-connection)).

[Setup](../README.md)

Managers and admins can cancel a checked-out non-lease stay on any later day with a reason. Preserve the checkout, audit trail and payments.

## Employee contributions

Under Reports > Admin reports, admins can run up to 366 Eastern calendar days, starting with the current month. Review one account to filter logged actions by type, open linked stays and compare gross payments with refunds, corrections and net receipts. Walk-ins are separate from reservations. Test stays and expenses are excluded where linked. Unlogged work cannot be inferred.

Monthly employee trends show months with activity. Shift collections use adjustable eight-hour Eastern time windows on each transaction date. Exceptions group discounts, reversals, corrections and refunds. Cancellation and no-show rates use arrival dates including walk-ins, excluding undone entries. Current issues use the latest assignment, including unassigned work. Retention measures the share of earlier customer accounts that checked in again during the period. Separate checked-in spaces count as individual stays.

## Customer consolidation

Admins and managers can open a customer, choose Merge duplicate and switch which matching account type to keep. Review the retained name, contact details, notes, vehicles, contacts, authorized drivers, reports and stays. Missing contact fields are filled from the duplicate. Other values remain in notes. Confirm the removed ID and give a reason. This permanently removes the duplicate and revokes active document links on both profiles. Reissue links as needed.

Choose Add to company from an individual or Add existing individual from a company. This copies contact information and links the accounts. Later contact edits are independent. No stays move by default. Choose personal stays to change the billing customer. Grouped stays move together. Active stays require a company-confirmed driver. Preview the net receipts and link count, give a reason and type the company ID. The company receives vehicle identifiers for the selected stays. Original personal vehicles and unselected stays remain. Payment entries retain their IDs, amounts and recording employees. Reissue revoked links for transferred stays. A linked individual can be selected again for later transfers.

## Combined invoices

Open the paying customer under Customers and choose Combined invoice. Admins and managers can search additional profiles by name, email, phone, plate or ID. Select stays and monthly periods individually, select all, or choose outstanding balances per profile. Confirm permission to include another profile's vehicle and billing information. Review the bill-to details, vehicle identifiers, service dates, due dates, charges, discounts, payments, refunds and combined balance. Test, unpriced and cancelled stays are excluded.

Download or print the PDF, share it with a supported device, or download the attached email draft and send it in a compatible mail app. This is a dated copy of existing charges. It does not reassign stays or post payments. Keep the sent PDF for reference. Generating another copy creates a new invoice reference.

## Combined payments

Admins and managers can select Record payment after preparing a combined invoice or reopen its number under Customers > Combined invoice > Saved invoices and payments. Previewing a new invoice saves the number and its membership. Older PDFs created before this feature have no saved membership. Recreate their selection before recording a payment.

Enter one amount already received, select the payment method and optionally enter a reference. Square records an existing payment without adding a fee or charging a card. Preview the allocation and confirm the total. Partial amounts are proportional to the positive balances on the selected billing periods. Leftover cents go to the largest fractional shares, with ties resolved by stay ID then billing period. The combined net balance limits payment. A credit on one stay remains there and reduces the total collectible.

A payment records one combined transaction with a receipt on each billing period receiving money. Existing receipt reports count these allocations individually. Staff can use the invoice number in the receipt note to reconcile them. Corrections and refunds follow the normal individual receipt workflow. The saved invoice shows the current balance and original combined payments. Changed charges or reassigned stays require preparing a new invoice.
