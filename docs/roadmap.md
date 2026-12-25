# GT Parking development proposals

[Project overview](../README.md) · [Requirements](requirements.md) · [Decision log](decisions.md)

## Available in the demo

The [calendar](../README.md#calendar), [reservation editor](../README.md#changing-a-reservation) and [change log](../README.md#change-log) are available for review. Staff can change rates with a reason and correct shared profiles separately.

[Company accounts](../README.md#company-accounts) support authorized drivers, group reservations and group leases, one invoice for a group, billing addresses and history across vehicles. Any customer can receive a [document link](../README.md#invoices-and-receipts) instead of a PDF.

[Front desk](../README.md#front-desk) includes manual no-shows, a waiting list, duplicate warnings, shift handover and recent activity.

[Monthly parking and leases](../README.md#monthly-parking-and-leases) includes manual monthly renewals, individual invoices and fixed-term space holds.

[Reservation folios and daily close](../README.md#reservation-folio-and-daily-close) cover advances, split receipts, confirmed extensions, employee activity and outstanding invoices.

[Lot inspections](../README.md#lot-inspections) support manual camera checks, lot walks, issue resolution and inspection history.

[Maintenance and incidents](../README.md#maintenance-and-incidents) link repair work to inspection findings and support explicit space holds and verified releases.

[Performance reports](../README.md#performance-reports) compare monthly and per-space charges and collections, utilization and current invoice aging.

[Employee permissions](../README.md#employee-access-and-activity) and operational activity review passed separate-account staging sign-in checks.

## Staff workflow priorities

The [staff usability review](staff-review.md) prioritizes clear payment and check-in details, safer reservation actions and shorter walk-ins. Test these proposals with employees before adoption.

Proposed order after the December 18 review:

1. Shift quick wins: the sign-out warning, reopening work after a reload and space quick actions. Done on December 18 ([D-062](decisions.md#d-062--resuming-work-after-a-reload-or-sign-out)).
2. Keep the live app [isolated on its host](production.md#current-staging-host) and test it under expected load on a separate copy. The staff app is [already in use](decisions.md#d-097--hosted-staff-app-is-live), and online bookings [share its database](decisions.md#d-101--online-bookings-use-the-staff-database).
3. A Needs attention panel on Front desk for overdue trucks, unpaid balances, renewals due and expiring leases, plus consistent tables and status badges.
4. Online booking [opened on December 23](online-launch.md#step-4-result). Keep the [Sandbox checkout private](online-booking.md#private-sandbox-checkout). The iPhone Apple Pay test passed and the first review findings were fixed on December 22 ([D-083](decisions.md#d-083--payment-review-fixes-and-hold-release)). The [staff rehearsal](production.md#sandbox-staff-verification) matched six advances totaling $1,170. Keep checking outstanding links, refund handling and payouts through the [remaining work](online-launch.md#what-can-wait-until-after-launch). Automatic [confirmation emails](online-booking.md#confirmation-emails) remain on hold. Review monthly autopay separately.
5. Company billing with credit limits and statements, one payment across a group’s spaces, an accounting export and carrier details such as USDOT and MC numbers and insurance expiry. Group leases and one invoice per group were added on December 18 ([D-068](decisions.md#d-068--group-leases-and-group-documents)).
6. An installable phone app, then plate capture, gate access and driver self-service.

Also added on December 18 at the operator’s request: marking the rest of an inspection empty ([D-063](decisions.md#d-063--marking-open-spaces-empty)) and a PDF performance report ([D-064](decisions.md#d-064--performance-report-pdf)), group leases with one group invoice ([D-068](decisions.md#d-068--group-leases-and-group-documents)) and customer document links ([D-069](decisions.md#d-069--customer-document-links)).

## Other ideas for review

| Area | Proposed changes |
| --- | --- |
| Payments | Define fee and credit policies. All approved employees can finalize the daily close. |
| Later integrations | Customer booking and payment are [open](online-launch.md#step-4-result). Evaluate automated messages and gate access later. |

## Open questions before live use

The staff app and online booking are already in use. Earlier evidence is in the [December 22 launch review](production.md#december-22-launch-review). Local recovery and container tests passed. A hosted recovery rehearsal and the decisions below remain open.

- **Which daily price should gttruckparking.com show?** It advertises $30 a day beside the link to online booking, which charges [$100 for now](decisions.md#d-108--temporary-online-day-rate). Its $30 offer also says it runs through December 31, 2026.
- **How should online customers learn that a day is 24 hours?** They book by date, but [checkout](../README.md#daily-checkout) bills each started 24 hours from check-in. A one-day $100 stay that leaves after 26 hours owes another $100. The booking page does not say so. The choices are to state the rule before payment or allow a grace period.

- Settled by [D-100](decisions.md#d-100--square-secrets-on-the-server): Square secrets stay on the server in encrypted files. Still open: how to back up the whole server without copying them.
- Settled by [D-101](decisions.md#d-101--online-bookings-use-the-staff-database): live online bookings use the current staff database.
- Settled by [D-102](decisions.md#d-102--receiver-alerts-by-email): payment receiver alerts go by email through [Healthchecks.io](receiver-installation.md#alerts).
- Settled by [D-096](decisions.md#d-096--online-change-and-refund-terms): cancellation and refund terms for [online parking](online-booking.md), and who handles payment reviews.

- When should customer emails resume? They are on hold. Postmark is the email service and `reservations@gttruckparking.com` the sender ([D-082](decisions.md#d-082--booking-confirmation-emails)), replacing the open service question in [D-061](decisions.md#d-061--one-click-email-in-the-demo). The business domain needs its sender records before live use. Should staff one-click sending move to Postmark too?

- Why does the payment receiver [always fail on some Square notices](receiver-installation.md#repeated-failures-on-december-25)? It needs one approved read of those payments in Square.

- Should this project folder move out of OneDrive? Its temporary build files were most of the upload queue when the [December 24 backup copy](../README.md#automatic-daily-backup) stalled. The daily backup task and the private settings files would have to move with it.

- How long should inspection photos, incident records and repair attachments be retained?

- Is 30 days the right life for customer document links ([D-069](decisions.md#d-069--customer-document-links)), and should a paid receipt link last longer?

- Should custom daily rates have a minimum or maximum, and should online prices rise with demand too ([D-099](decisions.md#d-099--custom-daily-rate))?

- How should staff settle a lease that ends early if a credit or refund is agreed?

- Do agreed prices include sales tax? Do [extra charges](../README.md#extra-charges) for services need it?
- Which spaces are between the workshop and office?
- Will the team enable [leaked-password protection](https://supabase.com/docs/guides/auth/password-security) on a qualifying paid plan?
- Repeat the [local concurrency and recovery rehearsal](../README.md#local-recovery-rehearsal) in an isolated hosted environment. Resolve payment and space exceptions and verify [opening balances](import.md#opening-balances) before importing.
- The live app has [a separate service account and resource limits](production.md#current-staging-host). Still confirm shared-host capacity, administrative access and backup recovery. Revisit separate hosting if load or recovery checks fail.
