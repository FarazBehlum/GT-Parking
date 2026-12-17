# Production cutover checklist

[Setup](../README.md#hosted-staging) · [Migration review](import.md#readiness-dashboard) · [Open decisions](roadmap.md#open-questions-before-live-use)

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
- Compare the newest verified backup with current business activity. Check delivery independently, test a separate restore and document acceptable data loss and recovery time. Agree on an incident contact and a rollback decision before release.

## Before accepting real traffic

1. Identify a separate production target and approved operators. Keep production secrets out of Git and synced personal folders. Rebuild with production public configuration. Do not deploy the smoke-test artifact. Disable public signup and keep internal schemas private.
2. Resolve tax treatment and billing rules. Verify fresh exports, physical inventory, approved identities and one-to-one receipt matches. Carry verified opening balances once. Keep historical customer data, signed decisions and private backups outside the repository.
3. Define which trial confirmations to preserve, map historical IDs to stable new IDs and verify invoice references. Excluding a test stay in reports does not remove it from occupancy or isolate the customer's other stays. Use an explicit list for migration. Never import the entire trial vault as production data.
4. Rehearse on a disposable hosted target with fictional accounts. Check permission boundaries, account revocation, simultaneous booking conflicts, payments, refunds, discounts, daily close, invoice generation and export totals. Confirm an isolated restore. Confirm the production backup schedule and recovery access separately. Local desktop backups cover only the trial.
5. Record the switch time in Eastern time. Pause new entries, retain the source snapshot and capture all changes since review. Compare counts, open spaces, invoices, net receipts by method and outstanding balances to the approved export before and after a dry run. Reject duplicate IDs and unmatched receipts. Obtain operator sign-off before writing.
6. After the authorized import, verify key bookings, role access, reporting and the first close. If totals or space assignments differ, stop new writes, preserve both copies and the transaction log, reconcile any later transactions and get approval before returning to a single source of truth. Never overwrite the only copy or allow parallel entry in both systems.
