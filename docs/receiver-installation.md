# Payment receiver installation plan

[Square preparation](online-booking.md#square-production-preparation) · [Credential check](production.md#december-23-square-credential-check) · [Production records](production.md)

**Status: draft for owner review, December 23, 2026. No stage is approved. Nothing here has been installed.**

The payment receiver is a small program that takes Square's payment notices, confirms each payment with Square and records it against the online reservation. This plan installs it switched off from the public. Opening online checkout is a separate decision.

## What the owner approves

| Stage | What happens | Effect on the live app |
| --- | --- | --- |
| 1. Build and rehearse | Finish the missing code and test it on fictional data and a private local restore. | None |
| 2. Database change | Add the receiver's restricted login and two small tables to the staff database. | Adds new items only. No existing record changes. |
| 3. Install the service | Start the receiver on the server, reachable only from the server itself. | None expected. The staff app is not restarted. |

Each stage needs its own yes. Approval of one does not approve the next. **Recommended now: stage 1 only.**

## Decision needed before stage 2

Should online bookings use the current staff database or a verified copy? This is an [open question](roadmap.md#open-questions-before-live-use).

**Recommended: the current staff database.** Online reservations and the front desk must see the same spaces. With two databases, both could sell one space. The staff database already has the [booking changes](production.md#december-23-employee-database-migration) and the [ledger identity](production.md#december-23-ledger-account). The cost is that a fault could affect live records, so the receiver's access is limited to one operation.

## What is missing today

Read-only checks on December 23 found the following.

- The [receiver](../tools/production-receiver.mjs) has no startup code, Square connection or database connection. It cannot be installed as it is.
- Its database permissions exist only as a [rehearsal file](../tests/receiver-permissions.sql) with rehearsal names. The staff database has none of them.
- The rehearsal used a full database administrator. The hosted administrator can create logins but has fewer rights, so the script must be rehearsed again with those limits.
- The [backup tool](../README.md#live-database-backup) covers three application schemas. It would miss a new one and does not save database logins.
- The server can reach the staff database directly over IPv6 only. The database accepts encrypted connections.
- The server has spare memory and disk space, and the planned local port is unused.

## Stage 1. Build and rehearse

1. Write the startup program. It loads the five [encrypted values](../tools/receiver-credentials.mjs), connects to Square and the database, and listens only on the server's own loopback address. It stops if any value or check fails.
2. Allow only encrypted database connections with a verified certificate, at most two at a time and with short time limits. Add a pinned PostgreSQL client package.
3. Log only the time, outcome and event ID. Never log amounts, names, notice contents or secrets.
4. Add a check-only mode. It confirms the Square location and the database permissions, writes nothing and exits.
5. Turn the rehearsal file into a reviewed migration with permanent names in a private schema. The receiver login can run one function and read no table.
6. Create the login without a password. Stage 3 sets it from the stored value, sending only a one-way SCRAM verifier so the password never appears in a command, log or migration.
7. Extend the backup tool to the new schema. Document how to recreate the login after a recovery.
8. Add an alert for a stopped receiver, repeated failures and payments with no matching notice. Agree with the owner where it goes.
9. Write a service file from the [credential template](../deploy/receiver-credentials.conf.example) with its own system user and memory and processor limits.

**Stage 1 passes when** the existing [receiver](../tests/production-receiver.mjs), [booking](../tests/online-booking.mjs) and [simultaneous payment](../tests/postgres-payments.mjs) tests pass against the finished program, the migration and its undo script pass on a disposable restore of a fresh backup under the hosted administrator's limits, every existing row matches before and after, and GitHub checks pass.

## Stage 2. Database change

1. Take a fresh live backup and wait for **Restore test passed**.
2. Rehearse the migration and undo script on that exact backup.
3. Show the owner the result and get approval for this change.
4. Apply the migration in one transaction. It cancels itself if the booking function differs from the rehearsed version, or if the lock is not available quickly.
5. Confirm that existing definitions are unchanged and that the new tables are empty. Staff may be working, so match any changed record to a logged staff action.
6. Take and verify a second backup that includes the new schema.

The new login has no password at this point, so nothing can sign in with it.

**Undo.** Run the undo script to remove the new function, login and tables. If the new tables hold any payment history, keep them and only disable the login. Never restore a backup over the live database.

## Stage 3. Install the service

1. Record the state of the staff app, cleanup timer, wallet test worker and the other website.
2. Create the system user and install the reviewed release in its own folder.
3. Set the login's password from the stored encrypted value.
4. Run check-only mode as the installed service.
5. Start the receiver on its loopback port. **Do not change nginx.** The public address keeps answering signed notices with 503.
6. From the server, confirm that unsigned and wrongly signed notices are refused with 403. Send one correctly signed notice with a made-up payment ID. Square should not find it, the receiver should answer 503 and no row should be written.
7. Restart the receiver once and confirm it recovers. Do not restart the server.
8. Repeat step 1 and confirm nothing else changed. Confirm the Production subscription is still **Disabled**.

**Undo.** Stop and disable the service, then disable its database login. The staff app, website and nginx are not involved. Keep the encrypted credentials.

## What this will not prove

- That Square can deliver a real notice. This needs the public route and the Production subscription, both closed here.
- That a real payment, refund or payout reconciles. No real transaction is part of this plan.
- That the whole server can be recovered. Provider backups stay off under [D-100](decisions.md#d-100--square-secrets-on-the-server).

## Remaining risks

- The stored Square token has broad account access. The receiver only reads with it, but anyone who obtained it could do more. Stage 1 checks whether Square offers a narrower token for this use.
- The staff app, the other website and the receiver share one server. An outage would stop all three.
- The Square account may also take other sales. Once notices are on, the receiver would log their event and payment IDs as unrelated and leave the booking records alone.

## Still closed after all three stages

Online checkout, the Production webhook, live payments, refunds, confirmation emails and the website reservation form stay exactly as they are. Opening any of them needs a separate plan and the owner's approval.
