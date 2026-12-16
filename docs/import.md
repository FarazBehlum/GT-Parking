# Read-only migration review

Run `python tools/preview.py "directory containing exports"` with Python 3. The script expects the original GT Parking Management System CSV filenames and row 6 headers. Keep output private. It does not write to the database.

Run **python tools/reconcile.py "export directory" "new private review directory"** with Python 3.9+ to build a review packet. Keep both directories outside the repository. The tool requires all eight exports and checks the numbered inventory. It refuses to overwrite an existing review.

- Compare manifest.json source hashes before relying on a review. Rebuild in a new directory after any export changes.
- Use review.csv source names and sheet rows to inspect the originals. Each row starts on HOLD. Record the verified target ID and reviewer notes privately. Multiple observations may describe one stay.
- Reconcile positive receipts by method against the original records. Card maps to Square. Investigate duplicate candidates, missing staff, missing methods and mismatched spaces. Totals before review include unresolved candidates.
- Compare occupied spaces with the stay register. Preserve historical blanks, check previously checked-in reservations for duplicates and confirm monthly anniversaries manually.

## Opening balances

Run **python tools/balances.py "export directory" "existing private review directory"** to generate balances.md once. The tool rebuilds the manifest and stops if the exports changed. Review the register, occupied snapshot and dashboard independently. Never sum across views. Keep unpriced stays unknown, separate credits from debts and avoid posting historical payments twice.

Link by exact legacy stay ID as text, preserving leading zeros. Use the unique register match first and the occupied snapshot as fallback evidence. A space mismatch is an assignment question. The original review's candidate register row requires both identifiers to agree and may be blank even when the balance report finds ID evidence. Hold missing or ambiguous IDs. Record each validated legacy ID against one generated app confirmation privately. Never derive a new confirmation by converting a legacy ID to a number.

Verify repeated receipts against processor transaction records. A two-day stay can have one payment covering both days. Retain the agreed price. Record owner-approved opening balances separately from unresolved receipt and assignment questions and recheck later payments at cutover.

No review decision writes to Supabase. Rehearse with a verified backup and compare balances and space assignments before live cutover.

| Export | Destination and checks |
| --- | --- |
| Parking Spots | B–V is a snapshot. Compare P to AA in the AA–AV register and verify the spot in AB. Stage stay IDs as text. Check dates, truck and trailer separately. Never post previous receipts again. |
| Reservations | Preserve reservation ID, contact, dates, assigned spot, total and status. Hold blank spots for manual assignment. Reconcile checked-in rows before creating stays. |
| Payments | Check Stay ID and spot against a unique stay. Verify date, Total Paid, payment method, employee and duplicate candidates. Ignore running totals as new receipts. |
| Customers | Review contact and company identity independently of plate ownership. |
| Monthly Customers | Review Stay ID, rate, next due date and autopay separately. Never initiate collection during migration. |
| Expenses | Verify date, category, description, amount, method and vendor before posting. |
| Incident Reports | Keep private until retention and historical import scope are confirmed. See [incident access](decisions.md#d-029--maintenance-and-incident-access). |
| Dashboard | Compare summary figures after reconciliation. No ledger writes. |

An approved crosswalk, source row fingerprint, duplicate resolution, reconciliation totals and a staging rehearsal are still needed before a live transfer.
