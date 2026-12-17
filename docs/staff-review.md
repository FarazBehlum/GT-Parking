# Staff usability review

December 17, 2026 · [Front desk](../README.md#front-desk) · [Roadmap](roadmap.md)

**Recommendation** — Start with the handoff from a selected stay to payment or check-in. Keep the current navigation and separate Availability page. These are proposals for staff testing. No screen, permission or billing rule changed.

## Fix first

1. **Keep the selected truck visible.** The payment form showed a dollar amount and defaulted to Cash. Neither that form nor the company check-in form showed the selected space, customer, plate or confirmation. Show those details and the balance in a compact header. Show the company beside the driver authorization checkbox. Make the chosen payment method explicit in the submit label, such as “Record $120 cash”. Keep support for split payments, advances, explicit driver authorization and existing price rules.
2. **Separate routine actions from releasing a space.** The tested arrival showed 11 action buttons after customer details, with Check in beside Cancel reservation. Put Check in and Record payment next to the balance. For a paid departure, lead with Check out. For an unpaid departure, show the balance and payment option. Keep invoices easy to reach. Group edits, history and exceptions under More actions. Separate cancellation and no-show from routine work, retaining eligibility, reason and confirmation checks.
3. **Protect work in progress.** Escape discarded a partially entered walk-in and reopened it blank. Ask before discarding changed fields. Let untouched forms close immediately. Keep drafts in the active session only and clear them at sign-out or lock.

## Simplify frequent tasks

- **Walk-in.** From the map via Availability → Today → space, the new-customer form showed 16 controls. Only name and the prefilled departure were marked required in that path. The submit button started 1,452 pixels down a phone screen and 1,444 pixels down on desktop. Start with returning-customer lookup, name, phone, plate, departure or open-ended choice, rate, amount and payment terms. Put optional billing, fleet and notes fields behind clearly labeled sections. Reveal driver checks automatically for fleet accounts. Keep the submit button reachable without covering fields or errors.
- **Availability.** Today starts an immediate walk-in. Scheduled arrival can also mean later today. Rename the choices “Check in now” and “Reserve for dates”. Keep the final availability check. Inside Front desk, offer both routes directly without adding sidebar items.
- **Returning to work.** Departures → Availability → Front desk returned to Arrivals. Remember the last queue and scroll position during the shift. Restore keyboard focus to the originating row after closing a panel. If the row is gone, focus the next row or queue heading. Opening Record payment left focus on the page body. Move it to the form heading or first field.
- **Search.** An exact confirmation showed a single result, but Enter did not open it. Allow Enter to open the single exact match for review. Keep ambiguous matches selectable. Never check in, charge or check out from search alone.
- **Map.** All 130 space buttons were in the tab sequence. On the phone, 108 were under 24 pixels tall in the initial view. Keep List and area navigation visible. Offer a keyboard shortcut to skip the diagram or use arrow keys within it. Keep the current map default until staff compare both views.

## Verification before adoption

Use fictional data. Ask a new employee and an experienced employee to complete these tasks unaided on each device. Record elapsed time, wrong selections, backtracking and requests for help.

| Task | Success condition |
| --- | --- |
| Two trucks owe the same amount | Identify the correct truck and tender before submitting. |
| Fleet arrival | Identify the company, verify its driver and check in without opening cancellation. |
| One-day walk-in | See the rate and submit without expanding optional billing details. |
| Later today | Create a reservation without immediate check-in. |
| Interrupted departure | Return to the selected queue without losing an unfinished entry or keyboard position. |
| Close the day | Compare cash, Zelle and Square separately and account for any variance. |

## Scope

Automated walkthrough of the staff interface in an isolated, fictional demo at 1366 × 768 and 390 × 844. The browser simulated the staff role on read responses and blocked business writes. Keyboard and screen measurements describe this test configuration. No employee timing study, real transactions, physical phone test or permissions audit was performed.
