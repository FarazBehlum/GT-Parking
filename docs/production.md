# Production cutover checklist

[Setup](../README.md#hosted-staff-app) · [Migration review](import.md#readiness-dashboard) · [Open decisions](roadmap.md#open-questions-before-live-use)

> **The hosted staff app holds real records.** Older entries below call it staging. Follow [D-097](decisions.md#d-097--hosted-staff-app-is-live) before any change there.

## Release review

**Online booking is open.** Customers have booked and paid at book.gttruckparking.com [since December 23, 2026](online-launch.md#step-4-result), and employees use the staff app for real records. Only the [Sandbox checkout](online-booking.md#private-sandbox-checkout) stays private. Use these checkpoints for later releases. Keep customer records, host details and evidence of access controls private.

| Stage | Required evidence |
| --- | --- |
| Local release | Clean build, application and migration tests, [fictional browser workflows](../README.md#fictional-browser-tests) and a [restore rehearsal](../README.md#local-recovery-rehearsal). |
| Private staging | Confirm admin MFA and recovery, manager and staff access, disabled account denial, signup restrictions and alerts. Rehearse simultaneous bookings and recovery with disposable accounts on a separate test project, never the live one. |
| Hosting | Verify the isolated runtime, TLS, rollback and unchanged operation of the other site before directing traffic. |
| Real operations | Confirm tax and early lease settlement rules. Reconcile physical inventory, customer links, payment exceptions and [opening balances](import.md#opening-balances). Verify the latest independent backup and a real recovery contact. |

The December 17 local rehearsal loaded 23 migrations. Two simulated employee sessions competed for one space. One booking succeeded, and a cold restore matched spaces, rentals, payments and customers. This covers a disposable PostgreSQL cluster. Hosted sign-in and disaster recovery require separate verification.

## December 23 Square credential check

The owner entered the Square Production token and signing key through a hidden prompt. All five values the [receiver](online-booking.md#square-production-preparation) needs are now stored encrypted and readable only by the server administrator. No value was displayed or recorded.

**Verified with Square, read-only**
- The stored token works. Square returned one location, active and in US dollars, matching the Developer Console. Its location ID and merchant ID were then encrypted on the server.
- The stored signing key matches the one Production subscription. That subscription is still **Disabled**, with the expected address and two payment events. Square's subscription list leaves the signing key out, so compare it with the individual record.
- The five stored values meet the format rules of the [credential loader](../tools/receiver-credentials.mjs).

**Simulated with fictional data only**
- The closed receiver, [signed payment reconciliation](../tests/payment-reconciliation.mjs) and [booking tests](../tests/online-booking.mjs) passed.
- Two [simultaneous payment runs](../tests/postgres-payments.mjs) on disposable PostgreSQL passed.

**Not done at this check.** No receiver service or database login was installed. The login was [added later](receiver-installation.md#stage-2-result). The receiver has not run with the real credentials, and Square has sent it no event. Nothing was deployed or activated. The closed service was [installed later](receiver-installation.md#stage-3-result) with owner approval.

## December 23 credential storage review

This was a read-only review before any Square secret is stored. Nothing was installed, deployed or activated.

- **Provider coverage.** Hetzner lists encryption at rest of Cloud data and backups as the [client's responsibility](https://docs.hetzner.com/general/security-and-identify/technical-and-organizational-measures/). Do not rely on the provider to encrypt disks, images or snapshots.
- **What the credential files protect.** Encrypted [credential files](online-booking.md#square-production-preparation) are unreadable if copied alone. They do not protect against a copy of the whole disk, because the host key is stored on it too, or against a server administrator.
- **Who can restore copies.** Hetzner describes [creating a server from a backup or snapshot](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/). Snapshots outlive the server and can move between projects. The pages reviewed do not say which project roles can restore. A read-only console check with the owner signed in found no snapshots in any of the account's projects, and no backups or API tokens in the server's project. The account access follow-ups were then confirmed, and a second check found no copies.
- **Recovery plan.** Never depend on the server's copy of a secret. If the server is lost or rebuilt, issue new values and enter them again. If a disk copy or administrator access may be exposed, replace the Square token, signing key and database password, then delete the old copies.
- **Entry method.** A fictional value passed through the server's built-in encryption tool and back without being saved to a file. The owner can type each value into a hidden system prompt, so no custom script is needed. The full prompt passed a rehearsal with fictional values in temporary memory. It kept the value off the screen, refused a short entry and refused to replace an existing file. The owner later used it for the [real secrets](#december-23-square-credential-check).

The owner chose to [keep the secrets on the server](decisions.md#d-100--square-secrets-on-the-server).

## December 23 disabled Production webhook

Square Developer Console showed one **Disabled** Production subscription for the [booking endpoint](online-booking.md#square-production-preparation) with two events. The console creation form lacked an off switch, so the operator used Square API Explorer with enabled set to false. Square returned HTTP 200 and the reloaded subscription list confirmed the disabled state. The separate Sandbox subscription remained enabled. No production receiver or payment was activated.

The public Apple Pay file still matched Square. After the owner accepted the [merchant terms](https://developer.apple.com/terms/apple-pay-web), Square Production showed book.gttruckparking.com as Verified. The subscription still showed Disabled and the public root redirected to the existing reservation form. It was [enabled later that day](online-launch.md#step-2-result) with owner approval. Do not create another subscription or send payment events to the readiness endpoint.

## December 23 Square setup checks

The [closed booking proxy](../deploy/book.conf.template) serves the current [Square association file](https://developer.squareup.com/reference/square/apple-pay-api/register-domain) at the exact HTTPS path, without a redirect or file extension. The public response matched the source byte for byte. The [setup URL](online-booking.md#square-production-preparation) accepts unsigned GET, HEAD and explicit zero-length POST checks only. A nonempty or signature-bearing POST received 503. Other booking API routes, cleanup and Sandbox remained unavailable on the customer host. The existing form and employee gate passed checks. The separate Sandbox subscription remained enabled and unchanged.

The server is ready for owner-side setup. No production credentials, webhook activation, domain registration, application deployment or payment were part of these checks.

## December 23 closed customer hostname

The owner approved DNS, TLS and closed routing for [book.gttruckparking.com](https://book.gttruckparking.com/). All four authoritative nameservers returned the new address. The certificate expires March 23, 2027. The renewal timer was active and a renewal dry run passed. The server uses HTTP webroot validation. Preserve the challenge path when changing redirects.

HTTP redirects to HTTPS. Both / and /book redirect temporarily to the existing [reservation request form](https://gttruckparking.com/#reserve). The API, webhook, cleanup, employee and Sandbox paths returned 404 on the booking host. No production booking process was started. The [private access checks](../tests/private-booking.mjs) and [public form checks](../tests/public-request.mjs) passed without login or submission. The other website remained reachable. The shared nginx configuration passed validation with listener protocol warnings on the other site. Its configuration was left alone.

See [opening requirements](online-booking.md#customer-booking-host). The proxy [opened to customers later that day](online-launch.md#step-4-result) with owner approval. No new database, payment or mail changes were included.

## December 26 daily price release

At 20:08 UTC the booking service switched to the December 26 sales tax release plus only the [daily rate change](https://github.com/FarazBehlum/GT-Parking/commit/acb1da3eea893e374f2dc640be2fe1df50174b14) in app/book/options.ts. Rollback is the preceding tax release. No database or staff app changes. The earlier same-day backup passed a new restore test before deployment. Attempts to capture a newer snapshot timed out.

Fictional booking tests passed. The private preview and public booking page showed $40 daily and $42.80 due with tax. The public URL returned HTTP 200 from the host. The external phone and desktop availability test timed out before loading. No payment was attempted. The separate Netlify homepage still needed publication at verification time.

## December 26 sales tax release

With owner approval, the booking page switched to [6e9c442](https://github.com/FarazBehlum/GT-Parking/commit/6e9c442f5bc1ef913d1f30043a78447a890a9ccc) at 17:51 UTC, which [adds Florida sales tax](decisions.md#d-118--online-prices-before-sales-tax) at checkout. The database and the staff app were not changed. Rollback is the December 25 build with the $50 rate and tax included.

- **Only this change.** The release is the previous live version plus the tax change and a small header fix for very wide fonts, on the `release/online-tax` branch. It leaves out the [new booking alert](decisions.md#d-110--email-the-owner-about-new-online-bookings).
- **Before.** A fresh live backup passed its restore test and every row matched. The booking tests and type check passed on the release branch, and [GitHub checks](https://github.com/FarazBehlum/GT-Parking/actions/runs/51984941772) passed for the same change on main. The new build showed the tax on a private port before the switch.
- **Afterwards.** The [public booking check](../tests/public-booking.mjs) passed at phone and desktop widths against live availability, and held nothing. Cleanup ran. The staff app, payment receiver and other website were not restarted.
- No payment was made. Check that the first real booking shows the tax in Square and confirms by itself.

## December 24 refund amounts release

With owner approval, the staff app switched to [a49dad0](https://github.com/FarazBehlum/GT-Parking/commit/a49dad0e616bca7c5762707a4490f6df13efd734) at 22:16 UTC, which shows the [paid and remaining amounts](decisions.md#d-113--show-the-paid-amount-when-refunding) on refunds and corrections. The database was not changed. Rollback is 608b8b7.

- **Only this change.** The release is the previous live commit 608b8b7 plus this screen change, on the `release/refund-amounts` branch. It leaves out [blocking spaces reserved for later](decisions.md#d-107--block-spaces-reserved-later) and the [new booking alert](decisions.md#d-110--email-the-owner-about-new-online-bookings). As before, a temporary copy of the release helper pointed at that branch and was removed.
- **Before.** A fresh live backup passed its restore test and every row matched. The test suites, type check and [phone test](../tests/adjust-phone.mjs) passed on the release branch on the operator's PC. [GitHub checks](https://github.com/FarazBehlum/GT-Parking/actions/runs/51675954630) passed for the same change on main. The private candidate checks passed.
- **Afterwards.** The sign-in gate, blocked guest calls, cleanup timer and request form passed, and the live files include the new text. The other website, booking page, payment receiver and wallet worker were not restarted.
- No signed-in check or test refund ran on the live app. Check the first real refund on its stay and in Daily close.

## December 24 third-party site release

With owner approval, the employee database received the [third-party site](../supabase/migrations/20261224200000_third_party_site.sql) payment method and the staff app switched to [608b8b7](https://github.com/FarazBehlum/GT-Parking/commit/608b8b71a7626580c5171524b933f30a221cdf67) at 08:57 UTC. Rollback is 28c013b, which also works with the updated database, except that it cannot close a day whose latest receipt is a site payment. Do not reapply the migration. It was run directly, so Supabase's migration history does not list it.

- **Only this option.** The release is the previous live commit 28c013b plus the third-party site change, on the `release/third-party-site` branch. It leaves out [blocking spaces reserved for later](decisions.md#d-107--block-spaces-reserved-later) and the [new booking alert](decisions.md#d-110--email-the-owner-about-new-online-bookings). The release helper only builds main, so a temporary copy pointed at that branch. Every other check in it was unchanged, and the copy was removed.
- **Database.** A fresh backup passed its restore, and the change passed a rehearsal on that copy, including a practice site payment and Daily close. The update was set to cancel unless the live rules matched the backup and the result matched the rehearsal. The block-space migration still applies after it.
- **Afterwards.** A second backup also restored. Every record was identical, and only the payment method rule and the internal parking function changed.
- **App.** The test suite, build and phone check passed on the release branch on the operator's PC. [GitHub checks](https://github.com/FarazBehlum/GT-Parking/actions/runs/51548673300) passed for the same change on main, but do not run on release branches. The private candidate checks passed before the switch. Afterwards the sign-in gate, blocked guest calls, cleanup timer and request form passed. The other website, booking page, payment receiver and wallet worker were not restarted.
- No signed-in check or test payment ran on the live app. Check the first real site payment on its stay and in Daily close.

## December 23 custom rate release

With owner approval, the employee database received the [custom daily rate](../supabase/migrations/20261223200000_custom_daily_rate.sql) and the staff app switched to [28c013b](https://github.com/FarazBehlum/GT-Parking/commit/28c013bf563b81bd5ef7321a05b65f1fdba5dd6e). Rollback is bcda7f2, which also works with the updated database. Do not reapply the migration. It was run directly, so Supabase's migration history does not list it.

- A fresh backup passed its restore and the [rehearsal](#december-23-custom-rate-rehearsal) again. The update was set to cancel unless the live function matched that backup and the result matched the rehearsed version.
- A backup after the update also restored. Only the internal parking function changed. Rules, access and views were the same and no records were missing. Staff kept working, and every edited stay matched a logged staff action.
- [GitHub checks](https://github.com/FarazBehlum/GT-Parking/actions/runs/51390190393) and the private candidate checks passed before the switch. Afterwards the app, cleanup timer, employee sign-in gate, blocked guest calls and [request form](../tests/public-request.mjs) passed. The other website and wallet worker were not restarted.
- No signed-in check or test booking ran on the live app. The first staff booking with a custom rate should be checked on its stay and invoice.

## December 23 custom rate rehearsal

The [custom daily rate](decisions.md#d-099--custom-daily-rate) passed on a disposable local restore of a fresh live backup. The rehearsal did not change the employee database or hosted app. The [release](#december-23-custom-rate-release) followed.

- The [backup](../README.md#live-database-backup) passed its checksum and every row matched on restore. Earlier attempts stopped because an employee session updated during the read, and saved nothing.
- After the [migration](../supabase/migrations/20261223200000_custom_daily_rate.sql), all existing records matched. Only the internal parking function changed, with the same owner and access. Replaying it changed nothing.
- On the copy, a custom rate booking and a $30 booking saved the right totals, and a wrong total was refused. Rollback restored the original state. Sign-in used local stand-ins, so hosted sign-in was not tested.
- [GitHub checks](https://github.com/FarazBehlum/GT-Parking/actions/runs/51389198332) passed on 3b3ca91.

## December 23 employee hold limits

With owner approval, the employee database received [limit_unpaid_online_holds](../supabase/migrations/20261223070918_limit_unpaid_online_holds.sql) as 20261223073141. Booking Test recorded the same source as 20261223072128. Do not replay either change. The employee transaction included checks specific to its verified backup.

- A fresh backup passed checksum and restore verification. The guarded transaction passed on an isolated copy with rollback. All original row fingerprints matched under lock, after commit and in the restored post-change backup. Sequences and exported Auth data also matched.
- Only the internal booking function changed among existing functions. Its definition matched Booking Test. The index was valid, the new column was present and execution remained restricted to the service role among API roles. Both online tables remained empty. No live test holds were created.
- The shared application still uses private Booking Test. Logged-out access checks passed. No app release, DNS change, payment enablement or email activation accompanied the database change.

## December 23 network limit release

With owner approval, the shared app switched to [bcda7f2](https://github.com/FarazBehlum/GT-Parking/commit/bcda7f21ab388a59eb356f089b84fc0312f57be6) after a fresh backup, checksum and local restore matched every application row. Rollback is 4ab5be2. No employee migration, customer hostname activation or website change was included.

- GitHub checks and private candidate checks passed. The deployed build contains limited_hold. The proxy sets X-Real-IP from the connection address. The main service and cleanup timer passed after activation. The temporary slot reported 143 on deliberate shutdown and its stopped status was cleared. Other processes retained their PIDs and restart counts.
- The release code ran locally with simulated employee authentication and fictional network headers. Its tags were passed to the hosted Booking Test operation under the service role before and after deployment. Six of eight holds across four networks succeeded. The third IPv4 hold and third IPv6 /64 hold failed as expected. A mapped IPv4 address counted with its original address. The ten-hold ceiling, retry, cancellation and expiry checks also passed.
- Tests rolled back. No active holds or tags remained. Booking, rental and payment data matched excluding scheduled cleanup timing and temporary network tags. The existing missing-notice exception remains. No signed-in traffic through the hosted employee proxy or Square checkout was used. Logged-out private access and the public request form passed at phone and desktop widths. Mail and live payments remain disabled.

## December 23 Sandbox hold verification

Booking Test recorded [limit_unpaid_online_holds](../supabase/migrations/20261223070918_limit_unpaid_online_holds.sql) as 20261223072128. Match the migration by name and content before synchronizing histories. Do not reapply it there.

- A transaction rehearsal and post-migration checks rejected hold three for one network and hold eleven across networks, even on different dates. The new operation rejected missing network tags. Identical retries preserved expiry. Release and expiry returned capacity and cleanup removed obsolete tags.
- The service role successfully called both booking operations. Direct table access was denied. Anonymous and employee roles still lack permission to execute the booking function.
- All fixtures rolled back. No active holds remained. Existing bookings, rentals and payments matched, excluding the scheduled cleanup retry timestamp and the new tag column. The earlier missing-payment exception remains intact. No Square calls, employee database access or deployment were needed.
- Before the [network limit release](#december-23-network-limit-release), the old operation shared a two-hold fallback across visitors.

## December 23 booking host preparation

The [customer host](#december-23-closed-customer-hostname) subsequently went online with checkout closed. The [unpaid hold caps](online-booking.md#unpaid-hold-limits) were first verified in Booking Test. The new migration passed on a disposable restore of the post-provisioning employee backup. All existing fingerprints matched, the booking function retained its role restrictions and rollback passed. The [employee migration](#december-23-employee-hold-limits) followed separately. Repeat the backup and rehearsal with current records and get owner approval before any employee change or shared release.

## December 23 ledger account

After separate owner approval, a fresh verified backup and an isolated employee insert rehearsal, the employee project received one dedicated **Online reservations** identity. It is for transaction attribution only. The app role is disabled, the address is unconfirmed and non-deliverable, and Supabase Auth blocks sign-in through 2226. A sign-in attempt using the generated password returned user banned. The password was discarded. The account had no sign-ins, Auth sessions or staff sessions.

All prior application rows matched before and after the employee insert. Existing Auth users, identities and MFA factors also matched. The updated backup passed a local restore. No booking was created. Logged-out checks confirmed private access and the public redirect. Live payments and email remain off.

Keep the identity disabled and preserve it for reporting. Do not invite it, reset its password, promote it or substitute it for the Booking Test actor. For a separately approved future cutover, retrieve the unique disabled employee ID privately from the target project and verify the Auth block again. The existing private checkout still uses Booking Test.

## December 23 employee database migration

With explicit owner approval, the employee database received the six [rehearsed booking migrations](#december-23-booking-rehearsal) in one transaction. Supabase recorded **20261223070128** as **online_booking_six_reviewed_steps**. It covers these repository versions in order.

- 20261222001007 online_reservation_checkout
- 20261222210000 online_payment_review_fixes
- 20261222220000 online_booking_without_weekly
- 20261222230100 rotate_expired_booking_links
- 20261222230200 online_refund_review
- 20261222230500 unreported_online_payments

Do not reapply these files or replay the hosted transaction. Its safety checks refer to a specific backup. For a new database use the reviewed source migrations. Compare definitions and reconcile history before any migration tooling that assumes identical timestamps.

The final preflight backup passed a local restore and guarded rehearsal after staff activity invalidated earlier snapshots. All original table fingerprints matched that backup when locked, after the six steps, after commit and in a separately restored post-migration backup. Existing function definitions and sequences also matched across backups. Both new tables were empty with row security enabled. The rental trigger was enabled. Of the three API roles, only service_role could execute the booking functions.

No email migration, ledger employee, live payment setup or app deployment was included. The private checkout still points to Booking Test. Logged-out checks verified the sign-in gate, blocked guest requests and public redirect. Obtain separate authorization before provisioning the disabled ledger identity.

## December 23 missing payment alert

The owner approved one fresh Square Sandbox payment. The test used the Booking Test server API and a fictional daily booking to avoid employee sign-in and live records. It exercised Square Sandbox and the deployed cleanup service on 4ab5be2, without testing the customer browser or a late webhook delivery.

- With the Sandbox subscription paused, Square completed one $30 test payment. The hold expired normally. The early checks left no note. Cleanup recorded one handover alert 12 minutes and 51 seconds after expiry.
- The Sandbox subscription was restored and verified enabled for both payment.created and payment.updated. No event or payment was replayed. Live payments and mail stayed off.
- The expired hold occupies no space. No stay or advance was created. Square reported one completed payment, an open order and a missing payment link (HTTP 404). The Sandbox ledger still tracks the expired link for follow-up. The next scheduled retry left exactly one alert and unchanged rental and payment counts. Keep this exception separate from the six confirmed advances. Leave the test record and staff note intact.

## December 23 application release

The owner approved the application update only. After a fresh [backup and local restore](../README.md#live-database-backup) matched every application row, the existing service switched to [4ab5be2](https://github.com/FarazBehlum/GT-Parking/commit/4ab5be29112b34c29969308e9a19c7e427b8f368). The rollback release is ed1030c. No employee database migration or signed-in staff test ran.

- GitHub checks and private candidate checks passed. The temporary slot reported exit 143 during its intentional stop. The operator cleared that status after checking it had no running process. The main app and cleanup timer were healthy at two subsequent checks. The wallet worker and other site retained their process IDs and restart counts.
- The logged-out [private check](../tests/private-booking.mjs) verified the employee gate, public redirect, blocked guest calls, rejection of unsigned requests and wallet domain file. The [request form](../tests/public-request.mjs) passed at 375 and 1366 pixels without submission.
- Booking Test returned availability in a read-only transaction. Before and after, six fictional advances matched $1,170 with no discrepancies or outstanding links. The synthetic missing-notice check passed again and rolled back. No Square payment, replay, webhook change or email was involved. The [separately approved Sandbox test](#december-23-missing-payment-alert) followed.

## December 23 booking rehearsal

- **Pre-migration recheck after the Sandbox test.** The earlier export omitted the shared document function in gt_links. The corrected [backup tool](../tools/live-backup.mjs) included it. The new archive passed its checksum, all earlier table fingerprints and function definitions matched, and the shared document definition matched on restore. The six migrations below passed again on an isolated local copy, including role checks, a disabled employee and rollback. An older archive was rejected for rehearsal. No hosted migration or identity provisioning ran. Obtain explicit owner approval before either change.
- The [private restore](../README.md#live-database-backup) matched every application row, function and view. Two snapshots had identical table fingerprints. Separate read-only queries are not a single transaction. The exercise used local Auth stubs. It does not prove hosted sign-in recovery, automatic daily backups or an independent off-device copy.
- On that disposable restore, checkout, payment review fixes, removal of weekly booking, expired link rotation, refund review and missing notices ran in that order. The email migration stayed out. Existing rows matched after all six. Only service_role among the three tested API roles could execute both booking functions. The disabled ledger employee insert passed and rollback restored the original fingerprints. Use the explicit list in [the tool](../tools/live-backup.mjs). Never push the entire migration history to the employee database.
- Booking Test recorded [unreported_online_payments](../supabase/migrations/20261222230500_unreported_online_payments.sql) as 20261223060057. A rolled-back synthetic check found no alert after nine minutes, one after eleven and no duplicate on another cleanup check. Rental and payment counts stayed unchanged. Anonymous and signed-in staff roles lacked execute access to the public booking function.

## December 22 launch review

The [launch plan](online-launch.md) sets which of these checks come before opening and which follow ([D-103](decisions.md#d-103--launch-first-then-keep-testing)).

> **Superseded.** Online booking [opened on December 23](online-launch.md#step-4-result) under [D-105](decisions.md#d-105--online-booking-opened). This review is kept as a dated record. For what is still open, see the [launch plan](online-launch.md#what-can-wait-until-after-launch) and [open questions](roadmap.md#open-questions-before-live-use).

On December 22, 2026 paid online bookings were on hold. Customers could [request parking](https://gttruckparking.com/#reserve). The staff-only Sandbox used fictional inventory. Live credentials and email delivery were off.

| Area | Verified | Still needed before paid bookings |
| --- | --- | --- |
| Server and database | The [release image](../tests/release-image.sh) passed checks in both modes. [Staging runs under its own account](#current-staging-host) with CPU and memory limits. | Keep production separate from staging. Confirm the shared host has capacity under expected load, test recovery and select approved production operators. Follow [D-097](decisions.md#d-097--hosted-staff-app-is-live) when choosing the shared staff and booking database. Match actual database definitions to reviewed migrations before cutover. |
| Operations and access | [Two competing bookings and a cold restore](../README.md#local-recovery-rehearsal) passed locally. | Repeat with fictional data on the chosen hosted platform. Verify independent backups, restored records, operator access, MFA recovery and alert delivery. Complete [security sign-off](#security-sign-off). |
| Parking records | The fictional import and receipt matching tests passed. | Reconcile current occupied, held and blocked spaces, customer matches, payments and opening balances against the approved export and physical lot. Obtain sign-off before importing. |
| Live backup | On December 23 a [live backup](../README.md#live-database-backup) was rebuilt locally and every row matched. | [Automatic daily backups](../README.md#automatic-daily-backup) with an encrypted OneDrive copy started on December 24. Repeat a recovery on another device. |
| Policies | Daily and first-month prices are set, and checkout [adds sales tax](decisions.md#d-118--online-prices-before-sales-tax). The owner approved the [change and refund terms](decisions.md#d-096--online-change-and-refund-terms), and checkout shows them before payment. Any staff member handles payment exceptions. | The updated private checkout is deployed. Give the staff who issue refunds access to Square. |
| Square and Apple Pay | [Six Sandbox advances](#sandbox-staff-verification) matched $1,170. [Private access and cleanup](#private-sandbox-access) passed. | Verify the intended merchant and location, hosted wallet presentation, notification settings, cleanup, refund and payout reconciliation. Obtain explicit approval before any live transaction or website switch. |

[Confirmation emails](online-booking.md#confirmation-emails) remain a separate owner decision. Checkout supports leaving them disabled. Agree on staff follow-up before accepting paid bookings without email.

### Release tests

GitHub Actions built a disposable image and started it without external networking. The [route checks](../tests/release-image.mjs) verified employee sign-in, private Sandbox access, the public redirect, the document page, site icon, robots file and absence of the demo API. The checks use fictional configuration and make no payment. Run `bash tests/release-image.sh` on a Docker host to repeat them. Keep this test image out of deployments.

The Windows rehearsal loaded 41 migrations at 57207db and 42 at 2566cbb, including the cancellation letter in the second run. A second employee waited and was denied a conflicting stay. A separate desk request waited for an online hold and was denied the same space. The unpaid hold counted as zero revenue. A simulated payment posted one $30 advance. Restoring the stopped database reproduced the booking audit, spaces, customers, stays and receipts. These checks used disposable local databases only.

Staging deployed 57207db on December 22 with the updated CSV parser. The public form and private booking checks passed again. The Apple Pay domain file remained available. The [cancellation letter](decisions.md#d-092--cancellation-letter) was subsequently migrated and deployed as recorded [below](#current-staging-host).

## Fictional shift results

December 17, 2026. The [repeatable shift](../README.md#fictional-shift-rehearsal) began with 130 spaces and empty customer, stay and payment ledgers. An admin left a handover. Staff handled bookings, a profile correction with employee history, a split deposit, a move, a full inspection, a paid no-show, a cancellation and an overstay. A manager corrected the payment method after the staff attempt was denied.

| Close | Cash | Zelle | Square | Receipts | Expenses | Net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | $35 | $615 | $92 | $742 | $6 | $736 |
| After $10 no-show refund | $35 | $605 | $92 | $732 | $6 | $726 |

The system rejected an unexplained $1 shortfall, a duplicate close and a stale count after the refund. The original close remained available. The $650 monthly agreement had a $580 payment and $70 discount. Only the $1,400 lease remained outstanding. The 25-hour stay incurred $62 after staff confirmed the extra day. Its payment appeared on collection day and its charge on the earlier start date.

This checks application calculations and database actions. It does not exercise live processors, physical cash handling or hosted authentication.

## Evidence from December 17, 2026

Status **Hold**. These results cover the tested revision only.

- A clean checkout built from the lockfile using fictional Supabase settings and both demo flags off. On loopback the production build showed employee sign-in, and a POST to the demo endpoint returned 404. Use a clean installation for deployment. A reused development dependency folder failed the build.
- In disposable local PostgreSQL, two overlapping requests for one space produced one booking. Restoring a cold copy preserved the tested spaces, customers, stays and payments.
- The 19 staging migration names matched in order. A comparison ignoring whitespace and semicolons found no SQL differences. This check does not detect manual schema drift or changes to whitespace in string literals.
- All 15 public tables had row-level security enabled. Neither the anonymous nor authenticated role had direct read or write privileges on them. All five application entry points allowed the authenticated role and denied the anonymous role. These checks do not replace end-to-end employee tests.
- Staging health checks reported no issues. Leaked-password protection was disabled. Review the policy-free tables against the restricted function design, foreign key indexes and observed index usage. Do not grant table access or drop indexes just to silence informational findings.

## Security sign-off

Keep the dated evidence, findings, account identifiers and remediation details private. Record the release revision, reviewer, scope and outstanding checks. A successful build alone does not constitute approval.

- Confirm the target host, account owners, identity recovery plan, administrative MFA and session timeouts. Test authorization with fictional employees after every role change.
- Verify public signup settings, schema exposure, table grants and function permissions. Review provider advisories and audit logs against the authorized test schedule.
- Review repository access, protected branches, dependency alerts, build provenance and deployment credentials. Keep private files outside source control and ordinary sync folders.
- Validate TLS, response headers, caches, logging, firewall boundaries and isolation from other sites on the deployed target. Keep local services private.
- Review the public document page (`/d`) and `shared_document`, the only database function visitors can call ([D-069](decisions.md#d-069--customer-document-links)). Confirm that a wrong, expired or turned-off code reveals nothing, that the links table stays closed and that proxy logs never hold the code. Consider a rate limit on that function before customers receive links.
- Compare the newest verified backup with current business activity. Check delivery independently, test a separate restore and document acceptable data loss and recovery time. Agree on an incident contact and a rollback decision before release.

## Access and recovery checks

- Deploy the matching hosted migration and client together. Confirm enrollment privately, test an MFA-verified administrator and a password-only manager, test an ordinary employee and rehearse lost-device recovery. Verify provider account MFA, compromised-password screening and sign-in rate limits separately. Keep internal schemas private.
- Protect the default branch with reviewed pull requests, passing tests and blocked force pushes and deletion. Verify dependency alerts, review automation permissions and use fictional fixtures in CI.
- Review authentication failures and unusual sign-ins with the responsible operator. Confirm who receives alerts and test delivery. Keep security logs free of passwords, codes, tokens, attachment contents and customer details.
- On the trial workstation, open **GT Parking Offline Backup** and select a writable USB drive. Wait for verification of both encrypted files. Eject and disconnect the drive. Inspect cloud sharing separately and rehearse recovery on an isolated machine. Keep every source until reconciliation and approval.

Open release questions include the recovery operator, alert recipient, backup rotation and date of the next independent restore exercise.

## Before accepting real traffic

1. Identify a separate production target and approved operators. Keep production secrets out of Git and synced personal folders. Rebuild with production public configuration. Do not deploy the smoke-test artifact. Disable public signup and keep internal schemas private.
2. Resolve tax treatment and billing rules. Verify fresh exports, physical inventory, approved identities and one-to-one receipt matches. Carry verified opening balances once. Keep historical customer data, signed decisions and private backups outside the repository.
3. Define which trial confirmations to preserve, map historical IDs to stable new IDs and verify invoice references. Excluding a test stay in reports does not remove it from occupancy or isolate the customer's other stays. Use an explicit list for migration. Never import the entire trial vault as production data.
4. Rehearse on a disposable hosted target with fictional accounts. Check permission boundaries, account revocation, simultaneous booking conflicts, payments, refunds, discounts, daily close, invoice generation and export totals. Confirm an isolated restore. Confirm the production backup schedule and recovery access separately. Local desktop backups cover only the trial.
5. Record the switch time in Eastern time. Pause new entries, retain the source snapshot and capture all changes since review. Compare counts, open spaces, invoices, net receipts by method and outstanding balances to the approved export before and after a dry run. Reject duplicate IDs and unmatched receipts. Obtain operator sign-off before writing.
6. After the authorized import, verify key bookings, role access, reporting and the first close. If totals or space assignments differ, stop new writes, preserve both copies and the transaction log, reconcile any later transactions and get approval before returning to a single source of truth. Never overwrite the only copy or allow parallel entry in both systems.
7. Before changing checkout environments, stop new checkouts and [check outstanding links](online-booking.md#closing-checks). Let existing holds finish or expire. Keep notification processing and cleanup available while verifying any remaining orders in Square. Confirm the public [request form and private testing paths](online-booking.md#website-handoff) still work until launch is approved.

## Isolated staging deployment

For the running service, follow [current staging host](#current-staging-host). The Docker instructions below describe the container option tested in CI.

Confirm the server fingerprint through the operator’s existing session. Check available memory, disk, ports and the active website’s proxy before selecting a free loopback port. Confirm the staging hostname is unused at the authoritative DNS provider. Leave the existing website, its records and its certificates alone.

Build [the image](../Dockerfile) from a clean tested commit outside the shared server. Set only the staging HTTPS origin and publishable key as build arguments. Never supply private keys, trial data or production credentials. Run the test suite separately before packaging. The [build context](../.dockerignore) excludes local data and the demo route.

```sh
npm ci
npm test
docker build --build-arg NEXT_PUBLIC_SUPABASE_URL --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY -t "gt-parking-staging:$(git rev-parse --short HEAD)" .
```

On a Docker host, use a separate container with memory and CPU limits. Publish container port 3000 only to the chosen loopback address and port. Validate the sign-in page, security headers, staging origin and absence of the demo API before adding a dedicated HTTPS host in the existing proxy. Validate configuration before any graceful reload. Confirm the other website responds normally before and after deployment.

Deploy subsequent tested versions alongside the running version on another free loopback port. Check health before switching only the staging upstream. Keep the previous image and upstream for rollback. Do not import records or run migrations as part of app startup. Test recovery links separately before using them remotely.

### Current staging host

Activated on 2026-12-17 under [D-056](decisions.md#d-056--staging-on-the-shared-host). The address, server login and copies of the server scripts are in the operator's private notes in `.local-hosting/README.md`, which Git ignores. Never commit them.

- **Runtime.** Under [D-094](decisions.md#d-094--application-isolation-on-the-existing-server), GT Parking runs as a dedicated non-login service account with CPU and memory limits. The service uses a read-only release, listens on loopback and checks its private Sandbox configuration at startup. The other website retains its own process. Both sites share a host and an outage could affect both.
- **Proxy and TLS.** A dedicated nginx site serves a staging subdomain of the business domain and proxies to that port. Certbot added the Let's Encrypt certificate and the HTTP to HTTPS redirect. The certificate renews on its own. Since 2026-12-17 the staging site hides the nginx version in response headers. The other website's nginx site, process and certificate are unchanged.
- **DNS.** One A record for the staging subdomain sits at the domain's authoritative DNS provider. The main site's records are unchanged.
- **Updates.** Review the full commit, CI results and migration dependencies. Use the private release helper to build with public client settings in a temporary account, verify the candidate on a second loopback port and activate the approved release. The previous pm2 deployment path is retired. Do not run migrations as part of startup.
- **Rollback.** Keep the previous read-only release. Activation restores it if the new service fails its checks. Test database compatibility separately. The operator steps are in the private notes.
- **Cleanup.** A service timer replaces the original cron entry. Verify one scheduler is active, the most recent run succeeded and the [booking audit](../tools/booking-audit.sql) agrees with Square. Keep the separate invitation-only wallet worker on its own lifecycle.
- **Apple Pay.** The initial isolated release omitted the externally managed verification file. Restored the original to both releases and verified an exact match over HTTPS without a redirect. The release helper now installs and compares it before each switch. The [public check](../tests/private-booking.mjs) also verifies it is reachable.
- **Verified on December 22, 2026.** The isolated service activated ed1030c. The previous release passed a separate startup and route check on loopback. The other website and the temporary wallet process kept their original process IDs and restart counts. No DNS or proxy changes were required. An employee checked availability at phone and desktop widths. Sign-out revoked access. The temporary login was removed. The [public request form](https://gttruckparking.com/#reserve) remained available. Live payments and confirmation emails stayed off.

### Earlier staging deployments
- **Verified on activation.** HTTP redirects to HTTPS. The sign-in page loads with the expected security headers. The demo API returns 404. The other website returned HTTP 200 before and after.
- **Verified on 2026-12-17 after the interface update.** The deploy checks passed. The sign-in card, site icon, robots file and no-index tag are live, the server header omits the version, the demo API returns 404 and the other website returned HTTP 200.
- **Deployed on 2026-12-18: inspections and report PDF (998bd87).** The deploy checks passed, the new inspection step and **Download PDF** are served, the demo API returns 404 and the other website returned HTTP 200 before and after. Neither feature was tested signed in on staging.
- **Applied by hand on 2026-12-18: [marking inspection spaces empty](../supabase/migrations/20261218075730_inspection_mark_empty.sql).** The operator ran the file in the Supabase SQL editor for the staging project, and a check of the stored inspection function confirmed the new step. Because it ran outside the Supabase CLI, it is not in the staging migration history, so a comparison of migration names will list it as missing. Running the file again is safe; it only replaces the function and keeps its permissions.
- **Deployed on 2026-12-18: PDFs in open tabs (2ad06bd).** This includes the customer document fix (f6111aa). The deploy checks passed. The performance report and customer document generators now arrive with the first page load, the demo API returns 404 and the other website returned HTTP 200 before and after.
- **Applied by hand on 2026-12-18: [group billing and customer links](../supabase/migrations/20261218201500_group_billing_links.sql), before its app code was deployed.** The operator ran the file in the Supabase SQL editor for the staging project and it completed without errors. A check then confirmed the links table, the new staff operations, that visitors can call the link function and that they cannot read the links table. The app then live ignores the new table and functions, so staff see no change until the matching code is deployed. Like the inspection migration, it is not in the staging migration history. Do not run it again: a second run stops at its first statement with “relation document_links already exists” and changes nothing.
- **Deployed on 2026-12-18: group leases, group invoice and customer links (06154ff).** This includes the report corrections and unused employee deletion (5a4671d). CI and the deploy checks passed. The new staff screens and the customer page (`/d`) are served with the no-index tag, the demo API returns 404 and the other website returned HTTP 200. Opening `/d` with an unknown code reached the staging database and showed the expected “expired or turned off” message. Not yet tested signed in on staging. A later check of the stored parking function found the [unused employee migration](../supabase/migrations/20261218160954_delete_unused_employee.sql) already applied on staging, so employee deletion is available. When it was applied is not recorded; running the file again stops at its first check and changes nothing.
- **Deployed on 2026-12-18: Front desk days (277c983).** CI and the deploy checks passed. No database change was needed. The live staff page includes the date box and previous and next day buttons for **Arrivals** and **Departures**, the demo API returns 404 and the other website returned HTTP 200.
- **Applied by hand on 2026-12-18: [extra charges](../supabase/migrations/20261218233000_extra_charges.sql), before its app code was deployed.** The operator ran the file in the Supabase SQL editor for the staging project and it completed without errors. A check then confirmed the new `charges` column on stays, the charge operations in the parking function, the payment limits that include charges and the charges on customer links. Like the earlier hand-applied migrations, it is not in the staging migration history. Do not run it again: a second run stops at its first statement because the `charges` column already exists, and changes nothing.
- **Deployed on 2026-12-18: extra charges (364a741).** CI and the deploy checks passed. The live staff page includes **Add extra charge**, the removal rules and the invoice line for each charge, the demo API returns 404 and the other website returned HTTP 200. Not yet tested signed in on staging.
- **Deployed on 2026-12-19: Front desk Staying list (0f29e6f).** CI and the deploy checks passed. No database change was needed. The live staff page includes the **Staying** list with its count line and “No trucks are checked in right now.” message, the demo API returns 404 and the other website returned HTTP 200. Not yet tested signed in on staging.
- **Deployed on 2026-12-20: Copy image and Download JPG (db1ac1d).** CI, a clean local install, test run and build, and the deploy checks passed. No database change was needed. The live staff page scripts include **Copy image** and **Download JPG** for customer documents, HTTP redirects to HTTPS, the sign-in page loads with the expected security headers, the demo API returns 404 and the other website returned HTTP 200 before and after. Not yet tested signed in on staging.

- **Deployed on 2026-12-22: online checkout in Square Sandbox mode (4697733).** The deploy checks passed and the other website returned HTTP 200 before and after. The booking server switched from `sandbox-verify` to `sandbox`. Its checkout writes to a separate Supabase test project with fictional data, not the staging project, so staff screens on staging don't show test bookings. The test project has every migration except the on-hold [email migration](../supabase/migrations/20261222200000_booking_confirmation_emails.sql), a disabled `Online reservations` employee and public signups turned off. A scheduled job on the server runs checkout cleanup every minute, and the private notes describe it. `/book` now opens the booking form, and a public availability check returned the expected price. The same day a paid test booking became a reserved stay with a Square advance in the test project, an unpaid hold expired on its own after 15 minutes, and **Start over** released a hold at once and deleted its Square link. Later that day weekly and monthly payments, a declined card, duplicate, stray and forged notices, a sold-out lot, desk conflicts and late notices all behaved as designed. The full list and one open cleanup question are in the [handoff](../HANDOFF.md). Weekly stays were then removed from online booking ([D-085](decisions.md#d-085--online-booking-without-weekly-stays)) and staging was redeployed.
- **Applied and deployed on 2026-12-22: Undo check-in (edfd494).** The [undo check-in migration](../supabase/migrations/20261222230000_undo_checkin.sql) was run on the staging project with the Supabase CLI before the app code, after a rehearsal that rolled back. A check confirmed the new rule, its history entry and unchanged function permissions. It is not in the staging migration history. Running it again is safe. CI and the deploy checks passed, the live staff page includes **Undo check-in**, the demo API returns 404 and the other website returned HTTP 200 before and after. Not yet tested signed in on staging.
- **Applied and deployed on 2026-12-22: Wire transfer (50a23cc).** The [wire transfer migration](../supabase/migrations/20261222230300_wire_transfer.sql) was run on the staging project with the Supabase CLI before the app code, after a rehearsal that rolled back. A check confirmed the new payment method, its Daily close count and unchanged function permissions. It is not in the staging migration history. Running it again is safe. It was not run on the separate booking test project, where online booking takes Square only. CI and the deploy checks passed, the live staff page includes **Wire transfer**, the demo API returns 404 and the other website returned HTTP 200 before and after. Not yet tested signed in on staging.
- **Applied and deployed on 2026-12-22: Cancellation letter (2566cbb, deployed with e95841f).** The [cancellation letter migration](../supabase/migrations/20261222230400_cancellation_letter.sql) was run on the staging project with the Supabase CLI before the app code, after a rehearsal that rolled back. A check confirmed the new document type, the customer link rule and unchanged function permissions. It is not in the staging migration history. Running it again is safe. CI passed for 2566cbb and the deploy checks passed. The live staff and customer pages include the letter, the demo API returns 404 and the other website returned HTTP 200 before and after. Not yet tested signed in on staging.

The original shared-account deployment described in the dated entries above was replaced by [the isolated service](#current-staging-host). See [remaining launch checks](#december-22-launch-review) before enabling paid reservations.

### Sandbox cleanup verification

On 2026-12-22 the isolated booking test project received the [cleanup migration](../supabase/migrations/20261222230100_rotate_expired_booking_links.sql) from commit 3fa431a. Supabase recorded it as 20261222215828 under the name rotate_expired_booking_links. Match by name and SQL before synchronizing migration history. Do not reapply it. The employee database was unchanged. Email delivery stayed off.

A rolled-back check claimed 25 expired links and then the 26th without repeats. A second rolled-back check verified early retry suppression, a due retry and the database expiry step. No fixtures remained. The local test suite, shift tests and production build passed. The scheduled job claimed the existing expired link and deferred its next attempt by five minutes. Square reported a missing link, an open order and a canceled attempt. Keep monitoring this order. Expiry releases the space even when cancellation cannot be proved.

The [audit](../tools/booking-audit.sql) matched six fictional advances totaling $1,170 to six completed Square payments by order, payment ID, currency and amount. One additional $60 payment had a review note and no booking advance or stay. Four worker payments and one other $30 payment were outside these orders. The latter is consistent with an earlier unrelated payment test but its purpose is unverified. No refunds appeared on the matched payments. This checks gross receipts only.

Before release, test the retry path on a cancellable link, resolve persistent exceptions, reconcile refunds and payouts separately, and review the Supabase warning about disabled leaked-password protection on the test project. Recheck the intended production project independently. Agree on cancellation terms and who handles payment reviews. Keep live checkout and email delivery disabled pending approval.

### Sandbox payment exceptions

Follow-up on 2026-12-22 supersedes the open items above. All amounts below are fictional USD.

| Case | Evidence and resolution |
| --- | --- |
| Expired $60 order | The only attempt was canceled for $59. The link returned 404 and the unpaid order had an outstanding digital fulfillment. Canceling both together succeeded. Square reported CANCELED before the PMS marked the hold expired. |
| $60 payment in review | A conflicting reservation occupied the space. No stay or advance was posted for this order. The full Sandbox refund completed. The digital fulfillment was canceled and Square closed the paid order as COMPLETED with zero due. The review note was closed with an audit entry. |
| Separate $30 payment | Same test card as the automated runs, unnamed item, no booking order match, no wallet worker note, no fulfillment. Consistent with the documented unrelated-payment test. The exact invocation is unproven. Excluded from booking receipts and left unchanged. |

Across this location's test payments, the $1,560 gross less the $60 completed refund reconciled to $1,170 for six booking advances, $300 for the four wallet worker tests and $30 outside booking. Four canceled attempts and a failure contributed nothing. These figures precede fees. The Eastern day ledger also showed six Square advances totaling $1,170. No daily close was posted.

The isolated booking project recorded the [refund review migration](../supabase/migrations/20261222230200_online_refund_review.sql) as 20261222221216. Match by name and content before synchronizing histories. Rolled-back database tests covered a refund before confirmation and duplicate and increasing refunds after confirmation. The [closing checks](online-booking.md#closing-checks) distinguish open notes from historical reviews.

Staging ran the booking changes at 11c26ff against only the isolated booking project. A new unpaid fictional checkout carried the payment label. Deleting its link returned the canceled order ID. Reading it again returned 404, while a repeat deletion returned 200 with only the link ID. The updated server checked the matching canceled order and location, released the hold, and returned expired on a repeat request. The final audit showed zero pending holds, open reviews, refund checks or ledger discrepancies. The wallet worker remained online with zero restarts. Live payments and confirmation emails stayed disabled.

### Sandbox staff verification

On December 22, 2026, a temporary employee with the staff role used the current app locally in hosted mode against the isolated booking test project. The [browser check](../tests/booking-staff.mjs) passed at 1366 and 390 pixels. Each confirmed stay appeared on its arrival date with the correct confirmation, space and paid status. Each folio showed the expected dates, full amount received, no processing fee and zero balance. Receipts and the Online reservations entry in Daily close each showed the same six advances.

| December 22 Eastern | Count |
| --- | ---: |
| Daily advances, one $30 and three $60 | $210 |
| Earlier weekly advance, before weekly checkout was removed | $210 |
| Monthly advance | $750 |
| Square expected and counted | $1,170 |
| Cash, Zelle and wire transfers | $0 |
| Difference | $0 |

The independent Square read matched all six. The [other Sandbox transactions](#sandbox-payment-exceptions) were excluded. A one-cent shortage required an explanation. The test left the day open and removed its temporary employee and sign-in. No live payments or emails were enabled.

The [local database test](../tests/online-booking.mjs) used all migrations and the same six amounts, with seven daily nights for the $210 case. It saved a balanced close as staff and rejected an unexplained shortage and a duplicate close. The [rehearsal instructions](online-booking.md#staff-screen-rehearsal) keep write tests separate from the Sandbox screens.

### Private Sandbox access

On December 22, 2026 staging deployed 15e27f5 with [employee-only checkout](online-booking.md#private-sandbox-checkout). The old public booking and return URLs redirected to the request form. Guest availability, checkout, status and cancellation returned 403. The private page required login, including on return from Square. The earlier wallet test page returned 404. The domain verification file stayed available and the wallet worker did not restart.

An employee checked availability at 390 and 1366 pixels. The same session was denied after sign-out. A signed-in account without employee access was also denied. The temporary employee and login were removed. Database permissions denied direct booking reads and booking function calls to anonymous and signed-in clients in the isolated project. The booking server retained access.

The public request form passed checks at 375 and 1366 pixels without a submission. The webhook URL responded and rejected an unsigned request. Cleanup rejected an unauthorized request. No payment or signed event was replayed.

The [booking audit](../tools/booking-audit.sql) and independent Square check matched six advances and $1,170, with no open review or refund notes. One unpaid draft created before deployment counted as a hold and an outstanding link, contributing zero to receipts. The local tests covered pending holds with and without a link, expiry, retry delays and a batch of 26 links. Keep live payments and confirmation emails off.

At the 15-minute deadline the audit showed zero active holds and one expired link due for cleanup. The next scheduled run marked the order expired. Square independently returned CANCELED with zero tenders and a 404 for the link. The final audit showed no active holds, no links due or waiting for retry and the same six advances totaling $1,170. The draft produced no payment or reservation.

## December 27 closed stay cancellation

After owner approval and a verified restore, the guarded migration was applied directly. The staff app switched from a49dad0 to [2434701](https://github.com/FarazBehlum/GT-Parking/commit/2434701ebe7e3621072a316e94c85781ce684412). Private and public checks passed and a read-only query confirmed the rule. The prior app remains compatible.
