# GT Parking development proposals

[Project overview](../README.md) · [Requirements](requirements.md) · [Decision log](decisions.md)

## Available in the demo

The [calendar](../README.md#calendar), [reservation editor](../README.md#changing-a-reservation) and [change log](../README.md#change-log) are available for review. Staff can change rates with a reason and correct shared profiles separately.

[Company accounts](../README.md#company-accounts) support authorized drivers, group reservations, billing addresses and history across vehicles.

[Front desk](../README.md#front-desk) includes manual no-shows, a waiting list, duplicate warnings, shift handover and recent activity.

[Monthly parking and leases](../README.md#monthly-parking-and-leases) includes manual monthly renewals, individual invoices and fixed-term space holds.

[Reservation folios and daily close](../README.md#reservation-folio-and-daily-close) cover advances, split receipts, confirmed extensions, employee activity and outstanding invoices.

## Other ideas for review

| Area | Proposed changes |
| --- | --- |
| Payments | Define separate fee and credit policies, and decide who may finalize the daily count in production. |
| Lot inspections | Compare trucks on site with recorded occupancy and flag discrepancies for review. |
| Reporting and permissions | Review receivables, revenue by space and employee activity. Define manager permissions for corrections. |
| Later integrations | Evaluate automated messages, Square collection, customer self-service and gate access separately from the initial release. |

## Open questions before live use

- How should staff settle a lease that ends early if a credit or refund is agreed?

- Do agreed prices include sales tax?
- Which spaces are between the workshop and office?
- Should refunds remain administrator-only?
- Have separate staff accounts, concurrent bookings, backup restoration and [historical balance reconciliation](import.md) been tested in staging?
