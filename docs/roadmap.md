# GT Parking development proposals

[Project overview](../README.md) · [Requirements](requirements.md) · [Decision log](decisions.md)

These ideas are under review. No implementation order or release date has been approved.

## Two candidates for the next improvement

| Proposal | What staff can do today | What would change |
| --- | --- | --- |
| Reservation calendar | Search Availability for a date range and open a stay from the parking map. | See spaces down the left and dates across the top. Select a booking to review it or an empty range to start a reservation. |
| More reservation edits | Change dates and move a vehicle while keeping the confirmation number. | Correct customer, vehicle and notes on a reservation. Review who may change an agreed rate and how to record the reason. |

The calendar is recommended first if the main problem is finding gaps across the lot. Broader editing would be more useful if staff regularly recreate reservations to fix errors.

The calendar should use the same availability checks as the booking form. A Monday-to-Tuesday stay costs one day and holds both dates until checkout. An overdue truck still occupies its space. Keep the existing date search usable on phones.

## Other ideas for review

| Area | Proposed changes |
| --- | --- |
| Front desk | Add no-show handling, a waiting list, duplicate warnings and a view of recent staff activity. |
| Customers and fleets | Add authorized drivers, group bookings, billing addresses and customer history across multiple vehicles. |
| Monthly parking | Track contracts, renewals, next payment dates, balances and invoices for negotiated rates. |
| Payments | Show charges, deposits, payments, credits and adjustments in a stay folio. Reconcile cash, Zelle and Square at shift close. |
| Lot inspections | Compare trucks on site with recorded occupancy and flag discrepancies for review. |
| Reporting and permissions | Review receivables, revenue by space and employee activity. Define manager permissions for discounts and corrections. |
| Later integrations | Evaluate automated messages, Square collection, customer self-service and gate access separately from the initial release. |

## Open questions before live use

- Do agreed prices include sales tax, and how should staff handle split payments or changes in payment method?
- Which spaces are between the workshop and office?
- Which employees may approve price changes and refunds?
- Have separate staff accounts, concurrent bookings, backup restoration and [historical balance reconciliation](import.md) been tested in staging?
