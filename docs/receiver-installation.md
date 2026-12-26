# Payment receiver installation plan

[Square preparation](online-booking.md#square-production-preparation) · [Credential check](production.md#december-23-square-credential-check) · [Production records](production.md)

**Status, December 23, 2026: the owner approved stage 1 and it is built and rehearsed. See the [results](#stage-1-results). Stage 2 is [complete](#stage-2-result) with owner approval. Stage 3 is [installed](#stage-3-result) with owner approval and was closed to the public at that stage. The owner received both test alert emails.** The receiver has since been updated and [connected to Square's notices](online-launch.md#step-2-result).

The payment receiver is a small program that takes Square's payment notices, confirms each payment with Square and records it against the online reservation. This plan installed it switched off from the public. Opening online checkout is a separate decision.

## What the owner approves

| Stage | What happens | Effect on the live app |
| --- | --- | --- |
| 1. Build and rehearse | Finish the missing code and test it on fictional data and a private local restore. | None |
| 2. Database change | Add the receiver's restricted login and two small tables to the staff database. | Adds new items only. No existing record changes. |
| 3. Install the service | Start the receiver on the server, reachable only from the server itself. | None expected. The staff app is not restarted. |

Each stage needs its own yes. Approval of one does not approve the next. Stage 1 was approved on December 23.

## Which database

**Settled by [D-101](decisions.md#d-101--online-bookings-use-the-staff-database): the current staff database.** Online reservations and the front desk must see the same spaces. With two databases, both could sell one space. The staff database already has the [booking changes](production.md#december-23-employee-database-migration) and the [ledger identity](production.md#december-23-ledger-account). The cost is that a fault could affect live records, so the receiver's access is limited to one operation.

## What was missing before stage 1

Read-only checks on December 23 found the following. Stage 1 addressed the code, permissions and backup gaps.

- The [receiver](../tools/production-receiver.mjs) has no startup code, Square connection or database connection. It cannot be installed as it is.
- Its database permissions exist only as a rehearsal file with rehearsal names. The staff database has none of them.
- The rehearsal used a full database administrator. The hosted administrator can create logins but has fewer rights, so the script must be rehearsed again with those limits.
- The [backup tool](../README.md#live-database-backup) covers three application schemas. It would miss a new one and does not save database logins.
- The server can reach the staff database directly over IPv6 only. The database accepts encrypted connections.
- The server has spare memory and disk space, and the planned local port is unused.

## Stage 1. Build and rehearse

1. Write the startup program. It loads the five [encrypted values](../tools/receiver-credentials.mjs), connects to Square and the database, and listens only on the server's own loopback address. It stops if any value or check fails.
2. Allow only encrypted database connections with a verified certificate, at most two at a time and with short time limits. Add a pinned PostgreSQL client package.
3. Log only the time, outcome and event ID. Never log amounts, names, notice contents or secrets.
4. Add a check-only mode. It confirms the Square location and the database permissions, writes nothing and exits.
5. Turn the rehearsal file into a reviewed script with permanent names in a private schema. The receiver login can run one function and read no table.
6. Create the login without a password. Stage 3 sets it from the stored value, sending only a one-way SCRAM verifier so the password never appears in a command, log or migration.
7. Extend the backup tool to the new schema. Document how to recreate the login after a recovery.
8. Add an alert for a stopped receiver, repeated failures and payments with no matching notice. Agree with the owner where it goes.
9. Write a service file from the [credential template](../deploy/receiver-credentials.conf.example) with its own system user and memory and processor limits.

**Stage 1 passes when** the existing [receiver](../tests/production-receiver.mjs), [booking](../tests/online-booking.mjs) and [simultaneous payment](../tests/postgres-payments.mjs) tests pass against the finished program, the migration and its undo script pass on a disposable restore of a fresh backup under the hosted administrator's limits, every existing row matches before and after, and GitHub checks pass.

### Stage 1 results

Tested on fictional data and on a private restore of a fresh live backup. The live database was only read. The server and Square were not used.

- **Program.** [payment-receiver.mjs](../tools/payment-receiver.mjs) has check, serve and health modes. It refuses to start if a setting, credential, Square or database check fails. The [real Postgres test](../tests/postgres-payments.mjs) covered forged, unknown, duplicate and simultaneous notices, a wrong certificate, a wrong password, a dropped connection, an outage and recovery. Its log held only time, event ID and outcome.
- **Database.** The [install](../deploy/receiver/install.sql) and [undo](../deploy/receiver/uninstall.sql) scripts ran without superuser rights. On the restored backup every existing row, table, rule and function definition matched after installing, undoing and installing again. The booking function gains one permission, for the receiver's own role. The scripts stay outside the automatic migrations because they create logins.
- **Undo limits.** The undo script refuses to run once payment history exists. Disable the login instead.
- **Password.** [scram-verifier.mjs](../tools/scram-verifier.mjs) produces the one-way verifier. Signing in with the real password worked against it.
- **Backup.** The [backup tool](../README.md#live-database-backup) now covers the receiver's tables, roles and permissions. A copy containing them restored with the same limits and recorded a fictional payment. The login comes back without a password, so set it again after a recovery.
- **Service.** The [service files](../deploy/receiver/gt-payment-receiver.service) run in the [GitHub checks](../tests/receiver-service.sh) with fictional credentials and no network. The [stage 1 run](https://github.com/FarazBehlum/GT-Parking/actions/runs/51450638273) passed.
- **Square token.** A personal access token cannot be narrowed. Square's [scoped tokens](https://developer.squareup.com/docs/build-basics/access-tokens) need an OAuth sign-in and must be [renewed within 30 days](https://developer.squareup.com/docs/oauth-api/refresh-revoke-limit-scope), so a missed renewal would stop payment recording. Square describes personal tokens as suitable for a business using only its own account. Recommendation: keep the current token.

**Still open**

- **Alerts.** The five-minute health check detects a stopped, stuck or repeatedly failing receiver, but at that stage nothing was sent. The [alert check-in](#alerts) was added afterwards.
- **Payments with no matching notice.** The booking app's existing [cleanup check](production.md#december-23-missing-payment-alert) leaves a staff note. It must run against the chosen database when online checkout opens. No separate check was added.

## Stage 2. Database change

1. Take a fresh live backup and wait for **Restore test passed**.
2. Run `node tools/live-backup.mjs rehearse-receiver "<backup folder>"` on that exact backup.
3. Show the owner the result and get approval for this change.
4. Apply the script in one transaction, with the booking function fingerprint from the rehearsed backup. It cancels itself if the booking function differs from the rehearsed version, or if the lock is not available quickly.
5. Confirm that existing definitions are unchanged and that the new tables are empty. Staff may be working, so match any changed record to a logged staff action.
6. Take and verify a second backup that includes the new schema.

The new login has no password at this point, so nothing can sign in with it.

### Stage 2 result

Applied to the staff database on December 23 with owner approval. **Do not apply it again.** It was run directly, so Supabase's migration history does not list it.

- The live comparison was repeated first and still matched the rehearsal. The exact rehearsed text ran as one transaction and its own access check passed.
- Afterwards the login could reach one privileged function and no tables. No password was set and it had no connections. Both new tables were empty.
- A second backup, now including the receiver's access, passed its restore test. Every existing function definition and 18 of the 19 existing tables matched the backup taken before the change. The other table holds staff sign-in sessions. One employee's last active time had advanced through normal use shortly before the change was applied.
- The staff app answered normally and the booking address still redirected to the request form. No app, server, Square, payment or email change was made.

### Stage 2 preparation

Prepared December 23. The live database was only read.

- A fresh backup passed its restore test. The install and undo scripts passed on that restored copy, and the backup tool saved the exact rehearsed text privately beside it.
- The install script now also checks the finished access on the live database itself. If the new login could reach any table or a second privileged function, the whole change cancels. The rehearsal proved this with a deliberate stray permission.
- A read-only comparison found the live booking function identical to the rehearsed one, no receiver items present, and both online booking tables still empty.
- If a migration or a day of staff work comes before the change, repeat the backup, rehearsal and comparison.

**Undo.** Run the undo script to remove the new function, login and tables. If the new tables hold any payment history, keep them and only disable the login. Never restore a backup over the live database.

## Stage 3. Install the service

1. Record the state of the staff app, cleanup timer, wallet test worker and the other website.
2. Create the system user, build the reviewed release with [build.sh](../deploy/receiver/build.sh) and install it in its own folder with the database certificate from Supabase.
3. Set the login's password from the stored encrypted value.
4. Run check-only mode as the installed service.
5. Start the receiver on its loopback port. **Do not change nginx.** The public address keeps answering signed notices with 503.
6. From the server, confirm that unsigned and wrongly signed notices are refused with 403. Send one correctly signed notice with a made-up payment ID. Square should not find it, the receiver should answer 503 and no row should be written.
7. Restart the receiver once and confirm it recovers. Do not restart the server.
8. Start the health check and send a [test alert](#alerts).
9. Repeat step 1 and confirm nothing else changed. Confirm the Production subscription is still **Disabled**.

**Undo.** Stop and disable the service, then disable its database login. The staff app, website and nginx are not involved. Keep the encrypted credentials.

### Stage 3 result

Installed on December 23 (03:11 to 03:21 UTC on December 24) with owner approval, from commit 6496b3d. The installed program files match that commit exactly.

- **Before.** A fresh staff database backup passed its restore test. The state of the server's other services was recorded.
- **Certificate.** Supabase's public database certificate came from its dashboard link. The server's connection to the database is encrypted and passes certificate and host name checks.
- **Password.** The login's password was set from the stored value as a one-way verifier. It was not displayed. The login still reaches no table and one function.
- **Check-only mode.** It refused to pass before the password was set. Afterwards it confirmed Square and the database with the real credentials and wrote nothing.
- **Notices.** From the server, unsigned and wrongly signed notices got 403. A correctly signed notice with a made-up payment ID got 503. Both receiver tables stayed empty.
- **Restart.** The receiver recovered from one restart. It and its health check start with the server. A full server restart was not tested.
- **Alerts.** Healthchecks.io accepted a normal check-in, a failure signal while the receiver was stopped for about 20 seconds, and a recovery signal. The owner confirmed that both the alert and the recovery email arrived.
- **After.** The staff app, cleanup timer, wallet worker, other website, nginx and public addresses were unchanged. The Production subscription is still **Disabled**. A second backup passed its restore test. The only record changes between the two backups were one employee's normal payment and check-in.

**For the next release.** Export files with `git -c core.autocrlf=false -c core.eol=lf archive` on Windows, or they get Windows line endings. Run the tools from the real release folder. Called through the `current` link path, they exit without doing anything. The service is not affected because it starts inside that folder.

## Alerts

The owner chose [email](decisions.md#d-102--receiver-alerts-by-email). Two ways to send it:

| | Outside monitoring service | Postmark |
| --- | --- | --- |
| How it works | The server checks in every five minutes. The service emails the owner if check-ins stop or report a failure. | The server emails the owner itself when it notices a failure. |
| If the whole server or its network is down | Still alerts, because the check-ins stop | Cannot send |
| Setup | One account and one private check-in address | Account, sender approval and domain records. Currently [on hold](decisions.md#d-082--booking-confirmation-emails). |

**Chosen by the owner on December 23: Healthchecks.io.** Its free plan covers [20 checks](https://healthchecks.io/pricing/), it alerts when an expected check-in is [late](https://healthchecks.io/docs/configuring_checks/) and it accepts an explicit [failure signal](https://healthchecks.io/docs/http_api/). Confirm email delivery with a test alert during setup. A check-in would carry no payment or customer details, but the service would see when the server checks in and from which address.

On December 23 the owner created the account and its check, and entered the private check-in address through the hidden prompt. It is stored encrypted on the server and its format was confirmed without displaying it. The [health check](../tools/payment-receiver.mjs) now checks in every five minutes, or reports a failure at once. It sends no message text, and never logs the address. It is [installed and running](#stage-3-result).

Set the check to a period of 5 minutes and a grace time of 10 minutes, with email to the owner. During stage 3, stop the receiver briefly and confirm that the alert and the recovery email both arrive.

### Repeated failures on December 25

Between 03:16 and 19:20 UTC on December 25, six Square notices, for three sales, failed on every delivery. Square kept resending them. Three failures in a row mark the receiver as failing until any other notice succeeds, so the alert went down and up several times. It cleared at 20:55 UTC.

- **No booking was affected.** The verified backup taken that afternoon has no online booking created on December 25, and both confirmed online bookings have their payment recorded. Other sales' notices were handled normally throughout.
- **Cause.** A read-only look in Square showed that the refused notices were completed $0 sales on the Square register. The [receiver](../tools/payment-reconciliation.mjs) required an amount above zero before checking whether a sale was a booking. The declined cards that followed those sales were handled correctly.
- **Fix.** A $0 sale is now accepted and recorded as unrelated. The database still refuses a $0 payment on a booking, and broken amounts are still refused. The [test](../tests/payment-reconciliation.mjs) covers each case. No database change.
- **Status.** Live since 03:06 UTC on December 26 (10:06 PM on December 25, Eastern), with the owner's approval and after a verified backup. The release is commit 3454500, and only that one program file changed. Only the receiver was restarted. Its startup check of Square and the database passed, its next health check passed, and the other services kept running. The previous release stays on the server for a quick return. No $0 sale has arrived since, so the first one is still to be confirmed.

## What this will not prove

- That Square can deliver a real notice. This needs the public route and the Production subscription, both closed here.
- That a real payment, refund or payout reconciles. No real transaction is part of this plan.
- That the whole server can be recovered. Provider backups stay off under [D-100](decisions.md#d-100--square-secrets-on-the-server).

## Remaining risks

- The stored Square token has broad account access. The receiver only reads with it, but anyone who obtained it could do more. See the [stage 1 results](#stage-1-results) for the alternative.
- The staff app, the other website and the receiver share one server. An outage would stop all three.
- The Square account may also take other sales. Once notices are on, the receiver would log their event and payment IDs as unrelated and leave the booking records alone.

## Still closed after all three stages

Online checkout, the Production webhook, live payments, refunds, confirmation emails and the website reservation form stay exactly as they are. Opening any of them needs a separate plan and the owner's approval.
