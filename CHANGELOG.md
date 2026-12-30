# Changelog

## 2026-12-30 — Employee points and 2027 annual bonus

- Implement confirmed v12 catalog (95 projects, 96 outcomes), monthly baseline 100, additive uncapped adjustments, audited events, task deadlines/daily overdue-bill deductions, next-day 08:00–24:00 appeals and evidence, rescheduling and immutable reversals.
- Add management/employee zh/en/ms pages, protected proofs, notifications, completeness review, >=600/full-year eligibility and RM10,000 highest-score tie sharing. Preserve wages, cash, paid snapshots and employee lifecycle.
- Add isolated training adapters, scoped HTTP/read-only-preview tests and transaction/date/bonus/UI coverage. Add 12 module tables through repeatable startup initialization on schema 86; no historical score backfill.
- Document verified source, manual factual inputs, operating steps, permissions, backups and exact-commit staged deployment with recovery. Source publication and AWS deployment are distinct; see [employee-points.md](docs/employee-points.md).


## 2026-12-29 — AWS test installation reported successful

- KC supplied `SANDBOX_VERSION=d7a8bcf2bdbc74a9622795a0eae7cc2326e1f3f5`, `SANDBOX_INSTALL=OK` and `PRODUCTION_HEALTH=OK`, with the test service enabled and synthetic accounts initialized.
- Recorded config backup `/var/tmp/kcs-sandbox-config-t8TqTVIu` and retained credentials only on the AWS host. Caddy formatting warnings did not prevent validation or success.
- Updated the project register and test installation status from the supplied terminal evidence. External 8443 access, TEST banner/login and real-device employee workflows remain to be verified. Documentation only; no service or application change.

## 2026-12-29 — Fix test installation on the existing Caddy server

- User-provided AWS evidence confirmed Caddy on 80/443, no Nginx command, Node 24.18.0 and no test service. The original installer's silent Nginx prerequisite caused the failed attempt.
- Detect the active proxy and support Caddy with a backed-up, validated, managed 8443 block; preserve existing routes and check disk/live drift. Gracefully reload the proxy, keep `kcs-api` running, and verify both production and test HTTPS before success. Retain the existing Nginx path for servers already using it.
- Report prerequisite and stage failures, stop on failed dependency installation, and restore service/configuration on activation failure without overwriting a concurrent operator edit. No database/schema, business workflow or permission changes.
- Added Caddy configuration/HTTPS integration and installer fault-injection tests. Updated project status and installation/recovery documentation; successful AWS installation remains unverified.

## 2026-12-29 — Independent driver and attendant test system

- Added a separate HTTPS 8443 test deployment with synthetic admin/driver/crew accounts, current sample trips, isolated DB/uploads/cookies and explicit admin reset/location setup.
- Kept ordinary attendance, arrival, expense and TN registration rules; added visible TEST labels and test document prefixes. Blocked external integrations and protected production storage through startup checks and the dedicated service configuration.
- Added a pinned-release AWS installer, tri-language test controls, live API isolation/reset tests and deployment instructions. Source readiness is separate from AWS installation; production was not redeployed by this change. See `docs/sandbox.md`.

## 2026-12-29 — Production deployment reported successful

- KC supplied `VERSION=652414b262d0b59f8b040bab3c11fec912817501` and `DEPLOYMENT=OK` from the AWS terminal after running the provided backup/build/deploy checks.
- Backup: `/var/lib/kcs/data/backups/crew-ticket-20261229T114805Z`. Updated the project register with user-reported deployment evidence; no direct live employee registration was observed.

## 2026-12-29 — Crew weight registration by factory TN

- Replaced attendant H-code joining with physical ticket lookup and explicit per-ticket registration. Enforced original eligibility, current session identity, reviewed revisions, normalized uniqueness, paid-period protection and idempotent claims.
- Stopped generating H codes, code notifications and next prepared loads after full unloading. Removed the prior crew-join requirement from driver unloading; retained stock control and existing ticket/document identities.
- Added immutable ticket participation sources/claims, preserving old membership and paid snapshots. Each registered crew member receives the corresponding net settlement weight; unregistered tickets remain visibly pending for that crew member.
- Updated three-language mobile and management presentation, read-only preview, isolated simulation, project register and earnings documentation. Validation and production status: `docs/crew-ticket-weight.md`.

## 2026-12-29 — Admin expense photo editing

- Added a separate Edit photos action for Operations Admin and Full Administrator in Expenses. Replace/add receipt or payment proof, or remove one while keeping at least one photo.
- Enforced current active roles, reviewed revisions, pending/void protections, explicit confirmation and idempotent retries on the server. Financial correction access and balances remain unchanged.
- Retained original files and before/after evidence in immutable correction history with authenticated viewing; failed database/file writes clean up new images.
- Added service, HTTP and multilingual UI regression coverage and updated the project register. See `docs/expense-photo-editing.md` for validation and deployment limits.

## 2026-12-29 — Expense receipt and payment proof

- Added two independent photo slots to mobile and management Expenses, including Cash Float entry. Receipt only, payment proof only, and both are accepted; neither is rejected.
- Added authenticated payment-proof viewing alongside original receipts in Expenses, vehicle Expenses, Cash Float and full-admin corrections. Filters and Excel exports distinguish and retain both evidence types.
- Added repeatable nullable payment-photo columns at startup. Preserved legacy receipts, original file bytes, account permissions, correction audits and single ledger postings; failed saves remove newly written files and retain form photos.
- Updated the shared in-memory mobile simulator, project register and verified regression coverage in `docs/expense-two-photos.md`.

## 2026-12-29 — Independent History categories

- Replaced the combined History table with 13 category pages, including separate leave, scheduling/GPS changes and purchase/sales/expense corrections.
- Added read-only category APIs with source-specific permissions, safe before/after fields and complete historical date coverage. Existing memo, appointment and finish-work processing remains intact.
- Added independent columns, filtering, sorting, complete-result export and 100-row display pagination. Kept Overview's yesterday/today and empty-state behavior.
- Recorded requirements and verification in `docs/PROJECT_MASTER.md` and `docs/history-categories.md`; no data migration is required.

## Schema v24

- Added stable Material Categories with approved Paper, Aluminium and Scrap Iron mappings; all other Products remain Uncategorized.
- Added generic non-OCC Branch Price Group assignment, whole-group repricing, Branch moves, audit/history, and guarded Delete/Merge/Archive/Hide management.
- Preserved all existing Product, Price Level, OCC Group and historical snapshot identifiers and values.
- Changed the Materials workspace to Category → Product → Price Group → Branch detail navigation with a single hierarchy back control.

## 2026-07-30 — Schema v22 Material Products

- Added `Material → Product → Price Group`; G1 and G2 are separate Products under the existing Iron Material.
- Added Full Name, Short Form, controlled Unit, fixed product Price Groups, Legacy Item mapping and future invoice snapshot fields.
- Added idempotent five-product Branch availability for OCC, MIX PLASTIC, SALI/TIN, G1 and G2 without inventing prices.
- Added a default dry-run conversion program, transactional explicit apply, unresolved-mapping safety gate and a read-only material issue report.
- No AWS deployment or production conversion is included.

## 2026-07-28 — Final production CJK source cleanup

- Replaced the remaining hard-coded Chinese in production JSX, fallbacks, prompts, placeholders, status text and import/export surfaces with translated or English-canonical source text.
- Added actual React component rendering through Vite SSR and JSDOM for Customer Branch, GPS Collector, Buyer, Operational Location and Excel/CSV Import & Export in English and Bahasa Melayu.
- Added a production-source CJK gate that reports the exact file, line and source text. Chinese is now limited to translation resources, tests and validation logic; dynamic business values are explicitly marked `data-i18n-raw`.
- No database, schema, migration or AWS operation is part of this change.

## 2026-07-28 — Production route i18n acceptance follow-up

- Removed remaining Chinese route labels, placeholders, empty states and status text from English and Bahasa Melayu rendering across Special Requests, Customer/Branch, Schedules, Data Quality, GPS recommendations, Employee, Vehicle, Location/Zone, GPS migration and Jodoo import surfaces.
- Added route-surface regression matrices for English and Bahasa Melayu, including the acceptance examples missed by the earlier key-only coverage.
- Replaced the unreliable browser `prompt()` used by Zone Rename with an accessible application Modal supporting translated validation, CJK place-name rejection, busy/error states, cancel and refresh-after-save.
- Kept all Customer, Branch, address, Area, Operational Location and Zone database values raw and unchanged. Schema remains v19; no migration or AWS data operation is included.

## 2026-07-28 — Three-language interface

- Expanded English, Bahasa Melayu and Chinese module dictionaries.
- Added client API error localisation and stable server error codes.
- Added validation preventing CJK characters in new or edited addresses and official place names.
- Changed new-database Zone initialization and fixtures to English/Bahasa Melayu names.
- Preserved existing v19 databases; no migration or production data change is included.
- Removed unused `DispatchPage.jsx` after confirming it was absent from App, tests and production routing.

## Unreleased — Schema v19

- Added explicit `removedMaterialIds` handling for Customer Material Pricing. Unused pricing is safely deactivated and audited; referenced pricing and cross-Customer removal are rejected or ignored without dangling references.
- Branch optional fields are now collected from the submitted HTML form, so an intentional empty string reliably reaches the API and becomes `NULL`; omitted API fields still preserve the stored value.
- Fixed Customer Special Price checkbox state overwrite by applying one functional, atomic pricing update; the amount input now appears immediately and validates non-negative values with up to three decimal places.
- Branch optional text fields now distinguish untouched fields from an intentional blank; clearing Notes writes `NULL` and remains visible in audit history.
- Fixed consecutive Customer Branch editing: each modal reloads by BranchID, prevents stale responses, resets validation state, closes only after a confirmed save, and refreshes the list.
- Standard, Outstation and Customer Special Price selectors now show the resolved RM/kg price immediately.
- Centralized Collection Frequency and weekday normalization for frontend and backend, including blank/legacy values and field-specific validation errors.
- Added Customer-level Standard Price and optional Outstation Price per Material.
- Added Branch Standard/Outstation selection without duplicating new actual prices.
- Migrated existing v18 Branch Materials to Standard with an idempotent legacy-price compatibility fallback.
- Added Customer pricing and Branch selection audit history, affected Branch lists and second confirmation.
- Added stable Customer + Branch + Material price resolution and immutable completed-stop snapshot tests.
- Added strict v17 → v18 → v19 migration and rollback documentation. AWS was not deployed.

## Unreleased — Schema v18

- Added Materials, unlimited Price Levels, Branch Price Lists and Special Prices.
- Converted legacy OCC prices into shared, idempotent OCC Price Levels.
- Added price change and branch assignment audit history plus dispatch stop price snapshots.
- Replaced Customer Branch OCC Price UI with multi-Material selection.
- Added Collection Frequency choices, multi-select weekdays, mismatch warning, On Call and Paused behavior.
- Added server-side `price_manage` authorization.
- Fixed Account/Profile outside-click and Escape closing.
- Made the sidebar independently scrollable and safe above the operating-system taskbar.
- Added v18 migration, test, backup, deployment and rollback documentation. AWS was not deployed.
# Schema v25 — Material Category management

- Added an independent OCC Category, ordered before Paper; Paper now contains the remaining three Products.
- Preserved OCC Product, Price Group, Branch assignment, pricing and history IDs during migration.
- Added audited Category create/edit, Product reassignment, and safe empty-Category deletion with Preview → Confirm workflows.
- Improved Confirm Group Price Change layout for desktop and single-column mobile use.
