# Working on GT Parking

Read README.md and the linked records before making project changes. Check the latest GitHub version of FarazBehlum/GT-Parking before editing.

During each project session, update the brief, requirements, decisions, and change log where the work affects them. Keep open questions visible. Preserve earlier decisions and link replacements. Avoid empty updates and scheduled runs.

Publish relevant documentation changes to GitHub and verify the saved content and links. Report any unsynced changes. Keep private information out of this public repository.

Use UI UX Pro Max for interface work. Review the phone layout, keyboard access, status indicators and large-touch list after map changes. Keep real exports and migration previews private.

Use the official Supabase and Supabase Postgres Best Practices skills for database and employee authentication work. When a task needs unfamiliar expertise, use find-skills to evaluate relevant, reputable options before proceeding.

**Live data.** The hosted staff app and its employee database (called "staging" in older notes) hold real business records. Never delete, reset, reseed, restore over or bulk-edit them, and never use them for test records or test accounts. Before any migration or deploy there, confirm a current verified backup and get the owner's approval. Test on local fictional data or the separate booking Sandbox project. See [D-097](docs/decisions.md#d-097--hosted-staff-app-is-live).

Hosting: private staging runs on a shared server. Read [current staging host](docs/production.md#current-staging-host) before deploy or server work. The address, login, scripts and rollback steps are in `.local-hosting/README.md`, which Git ignores. Do not commit those details, and do not change the other website on that server.
