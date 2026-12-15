# Employee workflows

**Open layout question.** Confirm which space numbers belong between the workshop and office before changing assignments or capacity.

- R-001. Show 130 unique numbered spaces with relative, admin-editable positions. Match the preliminary lot sketch and label the lower-right building as the office. Place 117–123 and 124–130 in two left-to-right rows in front of the office, with 117–123 closer to it. Confirm positions on site before relying on them.
- R-002. Separate reservations from parked trucks. Support walk-ins, moves, extensions, cancellations, blocking and explicit checkout. One active truck per bay, even after expected departure.
- R-003. Reuse customers, companies, contacts and vehicles. Keep walk-in details optional beyond the customer name and payment terms.
- R-004. Track agreed amounts independently of individual receipts. Preserve administrator adjustment reasons and employee attribution. Report net cash, balances, occupancy and departures separately.
- R-005. Restrict database access to approved employees. Keep private exports outside version control. Reconcile source keys before importing.
- R-006. Keep gate access, reminders and automatic Square collection outside the initial release. Future workers can consume audited events using an idempotent event ID. Reconcile provider references before adding automated receipts.

- R-007. Provide a separate Availability screen. Only show spaces free for the entire requested stay. Hide new booking actions on assigned map spaces and show arrival and departure dates.
- R-008. Today searches from now until the next Eastern midnight by default. Staff can change departure and check in a walk-in from the results. A blank, current or elapsed arrival minute today starts the same search with the requested departure. Later times remain scheduled arrivals.

- R-009. Give employees searchable Front desk lists for outstanding arrivals, departures remaining today and overdue parked trucks. Open the existing stay from each list and link to Availability for new bookings.

- R-010. Charge $30 per started 24 hours for cash or Zelle and $31 for credit card. Support negotiated monthly prices and deferred walk-in pricing.
- R-011. Print a customer confirmation with the rate and agreed amount. Show recorded transactions and the remaining balance on receipts. Omit staff notes and distinguish unpaid bookings.

- R-012. Let staff select a customer or stay and preview a branded invoice, receipt or confirmation. Support printing, PDF download, an unsent email with a PDF attachment and device sharing. Exclude internal notes and unrelated customers.

- R-013. Show Eastern calendar dates only for the invoice parking period and payment deadline. Keep exact times for availability and billing.

[Setup](../README.md)
