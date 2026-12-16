# Read-only migration review

Run `python tools/preview.py "directory containing exports"` with Python 3. The script expects the original GT Parking Management System CSV filenames and row 6 headers. Keep output private. It does not write to the database.

Run **python tools/reconcile.py "export directory" "new private review directory"** with Python 3.9+ to build a review packet. Keep both directories outside the repository. The tool requires all eight exports and checks the numbered inventory. It refuses to overwrite an existing review.

- Compare manifest.json source hashes before relying on a review. Rebuild in a new directory after any export changes.
- Use review.csv source names and sheet rows to inspect the originals. Each row starts on HOLD. Record the verified target ID and reviewer notes privately. Multiple observations may describe one stay.
- Reconcile positive receipts by method against the original records. Card maps to Square. Investigate duplicate candidates, missing staff, missing methods and mismatched spaces. Totals before review include unresolved candidates.
- Compare occupied spaces with the stay register. Preserve historical blanks, check previously checked-in reservations for duplicates and confirm monthly anniversaries manually.

## Physical occupancy

Use the [Migration Center](../README.md#migration-center) on a trusted device. The first release reviews one local Parking Spots CSV at a time. The original row 6 headers, unique spaces 1 through 130 and Available or Occupied statuses are required. The tool compares the space list with register entries by exact stay ID. It keeps relevant parking fields and flags in memory. It never sends the review to Supabase.

1. Confirm the export is current. Start with **Listed occupied**, then check the remaining spaces for unexpected vehicles. Use **Source issues** for missing, ambiguous or inconsistent records.
2. Select a space, observation method and actual status. Record a plate if visible. **Temporarily away** preserves an occupied assignment. An empty observation on an occupied space requires investigation.
3. Approve a matching check. Explain any discrepancy before approving a resolved observation. Use **Place on hold** with notes for uncertain or blocked spaces. A hold here does not block inventory.
4. Recheck held spaces. Each recorded observation appends the administrator's displayed name, device timestamp, method, notes and decision. Counts use the latest check per space. Review all holds separately even after reaching 130 checks.
5. Download the private JSON after recording changes. Verify the file and reopen it on the next session. Use one working copy. Files are unencrypted, editable and not synchronized. Names and device times in a local file are review aids, not verified audit evidence. Unsubmitted form edits are not saved.

Only use fictional records in the demo. The demo simulates an administrator and is not an authenticated workspace. Never commit exports or review files. Approval means the observation was reviewed. Customer identity, payment allocation and final import require separate verification.

## Customers and historical payments

Use the admin [Migration Center](../README.md#migration-center). Select the original Customers, Parking Spots, Reservations, Monthly Customers and Payments CSVs together. Each sheet must have its original headers on row 6. You can use a subset, but missing files limit comparisons. Use one export set per review. For a walkthrough, choose **Try fictional data**.

### Customer review

1. Choose **Customers & duplicates**. Select the most complete identity and mark it **Keep as primary**. A source row can be a primary even when the Customers sheet is empty.
2. Review other rows against the primary. Phone, email, company, name, plate and ID similarities are clues. A company can have multiple drivers, and a vehicle can change owners. Check the evidence and supply a reason before confirming each link.
3. Keep separate identities as distinct primaries. Place uncertain rows on hold with notes. Review dependent links before changing a primary. Identity decisions never collapse two stays or move payments.

### Payment review

1. In **Payment matching**, check the original date, employee, tender, customer, space and amount. The review uses Total Paid only. Card means Square. Blank, nonpositive or malformed amounts cannot be matched as receipts. Prior payments, running totals, monthly rates and reservation notes are not new payments.
2. Match the exact stay ID as text, including leading zeros. If no register ID matches, check reservation IDs. Snapshot evidence can help investigate a move but cannot receive a payment. Select a verified destination and explain manual matches and warnings. An invoice exceeding its quoted charge needs a reason. Verify any processor references privately.
3. For repeated entries, first match the retained payment. Select that matched receipt on the other same-amount row, verify and explain before **Exclude duplicate**. If both payments were legitimate, document the evidence for separate matches. Hold unresolved items.
4. Review the matched total separately from opening balances. Only the latest decision per payment counts. The matched total is not a collection or permission to repost previously recorded money.

Download the combined private review before leaving and reopen its JSON to resume. Decisions include the displayed reviewer, local device time and history. Only recorded actions are saved. Files are unencrypted and editable. Keep them outside source control. This workflow neither writes to Supabase nor changes the original CSVs.

## Readiness dashboard

Use the admin [readiness screen](../README.md#migration-readiness) on a trusted device. Load the saved occupancy and links reviews from the same export set and the [reviewed opening folios](#reviewed-opening-folios). Open all three JSON files together when possible. Replacing a customer review clears previously paired folios unless you supply them again. Clear the fictional example before reviewing private files.

- Approved counts include approved physical spaces, primary and linked customer rows, matched payment rows and reviewed folios that pass the comparison checks. These counts are review items, not unique customers or vehicles.
- Discrepancies include holds and unresolved flags. Pending items still need a first decision. Excluded items are confirmed duplicate receipts. Progress counts approved and excluded items as resolved.
- Click a count and filter the queue by area or search text. Reopen the affected source row to change a decision. For mismatched amounts, verify source evidence and regenerate the private opening review. A new decision supersedes the previous one for counting purposes.
- Opening amounts come from reviewed folios only. Recalculate each agreed charge less a documented discount and payments. Sum positive balances and show credits separately. Matched receipts are supporting evidence and are never deducted again. Missing files must not be interpreted as zero debt.
- Read the opening total as all reviewed debt, including disputed amounts. The Approved and Unresolved rows split it by folio check and show credits separately. An unresolved stay without a reviewed folio appears in the queue without contributing a dollar amount.
- A folio needs a unique matching register entry, approved stay identity, approved monthly identity when used, matching amounts and payment evidence. A pending or held payment with that ID blocks approval. Verify it in Payment matching. A confirmed duplicate adds nothing and a manual match follows the selected stay. Payments without an ID still need separate review.
- Select a folio to see the discrepancy, discount documentation and available source links. Approval here refers to the folio checks only. Check the remaining dashboard items before final verification.
- Review missing inputs, mismatched occupied records, unpriced stays, ambiguous IDs and payment differences. Confirm the source set and later transactions independently. Local file checks cannot establish that every record is current. Readiness is a review aid, never authorization to post or launch.

Save changed occupancy and link reviews in their own tabs before leaving. The dashboard recomputes its status locally and does not modify the files or Supabase.

## Agreements and dates

Run **python tools/agreements.py "export directory" "existing private review directory"** with the original manifest. It verifies the eight export hashes and creates agreements.json once. It lists individual source cells, including repeated evidence from different views. Counts of observations are not counts of stays.

- Compare December arrivals with earlier January dates in the same year. The review proposes the following January and checks standard daily quotes as supporting evidence. Confirm corrections before applying them to a private copy. Keep original cells and source hashes for comparison.
- Check an unpriced entry against the occupied list. A stale ID in an available space does not establish occupancy. Missing rates stay unknown until staff agree a price. Do not infer a free stay, payment or new charge.
- Compare the current period charge and payment separately from the next rate and renewal date. A space match may help investigate dates. It cannot replace an exact ID match. Confirm non-anniversary renewals manually and keep legacy autopay inactive.
- Keep payment notes separate from verified receipts. A corrected date must not silently change price, balance, spot, availability or confirmation.

### Applying approved dates

Run **python tools/date_copy.py "export directory" "private review directory" "new private copy directory" F23 AH42** with the example cell references replaced by the exact approved cells in agreements.json. The supported columns distinguish reservation departures (F), register departures (AH), snapshot departures (I) and monthly due dates (E). Use only reviewed January year changes. The utility rejects changed inputs, unknown or repeated cells and existing output directories.

The new directory contains eight exports and a manifest tracing the approved edits to the original fingerprints. Only use a complete copy with a manifest. Compare every cell with the originals, then run a fresh review in a different directory. Keep unresolved dates, unpriced stays and conditional balances on hold. The copy does not update derived dashboard totals or post transactions.

## Opening balances

Run **python tools/balances.py "export directory" "existing private review directory"** to generate balances.md once. The tool rebuilds the manifest and stops if the exports changed. Review the register, occupied snapshot and dashboard independently. Never sum across views. Keep unpriced stays unknown, separate credits from debts and avoid posting historical payments twice.

Link by exact legacy stay ID as text, preserving leading zeros. Use the unique register match first and the occupied snapshot as fallback evidence. A space mismatch is an assignment question. The original review's candidate register row requires both identifiers to agree and may be blank even when the balance report finds ID evidence. Hold missing or ambiguous IDs. Record each validated legacy ID against one generated app confirmation privately. Never derive a new confirmation by converting a legacy ID to a number.

Verify repeated receipts against processor transaction records. A two-day stay can have one payment covering both days. Retain the agreed price. Record owner-approved opening balances separately from unresolved receipt and assignment questions and recheck later payments at cutover.

No review decision writes to Supabase. Rehearse with a verified backup and compare balances and space assignments before live cutover.

### Reviewed opening folios

After checking the original totals, create opening_review.json privately with source_sha256 from the reviewed manifest and an approved array of entries. Each entry needs legacy_id as text. Include monthly_row only when the monthly agreement applies to this period and its ID and space match the register. An optional discount object requires amount in dollars as text, reason, recorded_by and recorded_at. Without a recorded discount, keep any shortfall due.

Run **python tools/opening_folios.py "reviewed exports" "private review directory"**. The new opening_folios.json covers selected stays only. Compare it with source totals and explain each difference. Keep credits separate. No receipt or automatic folio closure is posted.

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
