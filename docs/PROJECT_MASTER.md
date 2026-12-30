# KCS project register

Updated: 30-Dec-26 (Asia/Kuching).

This register links verified project requirements and implementation notes. The repository's `AGENTS.md` remains the record of previously confirmed product requirements. No separate uploaded KCS master file was found during the history-category review.

## Current confirmed change — employee points and annual bonus

KC authorized development against confirmation v12 on 30-Dec-26. The verified prior workspace copy was used after the new attachment transfer failed. Latest choices: next-day 08:00–24:00 appeals/corrections; formal 2027 counting; monthly 100 plus all adjustments; no caps; daily outstanding-bill −3; full year by 31-Dec-27; complete annual data and >=600; eligible highest ties share RM10,000.

- Added 95 adopted projects / 96 outcomes, desktop management, employee ledger/tasks/appeals, notification badges, audited reversals, deadline worker, monthly completeness and annual awards. Disciplinary outcomes remain separate from numeric deductions/account lifecycle.
- External facts require verified registration; deadlines and calculations run automatically after registration. No WhatsApp scraping, automatic payroll payment or speculative historical penalty migration.
- Existing dispatch, expense/cargo workflows, wages and paid snapshots remain independent. Employee preview stays read-only; mobile simulation stays in memory.
- Additive 12-table module on schema 86; source and operating/admin/deployment/recovery detail: [employee-points.md](employee-points.md). Exact-commit deployment script stages the build and backs up database/uploads/frontend before activation. **AWS deployment has not been observed for this release.**

## Previous confirmed change — independent employee test system

KC confirmed a separate test system for driver and attendant accounts, then selected the existing domain on HTTPS port 8443 and requested AWS installation guidance. No DNS change or second server is required for this selected layout.

- Separate service, unprivileged user, database, photos and session cookie; synthetic test administrator/driver/attendant accounts and current sample trips. No production records or credentials copied.
- TEST labels, ordinary employee workflows/approval rules, isolated per-ticket weight registration and expense proofs; administrator can set synthetic GPS locations and explicitly reset every test record/photo/session.
- KC supplied AWS diagnostics after the first installation attempt: Node `v24.18.0`, Caddy active on 80/443, Nginx absent, `kcs-sandbox` not found, and 8443/8788 unused. The initial Nginx-only installer exited early. The corrected installer detects Caddy, preserves existing routes, backs up and validates its managed 8443 addition, checks production/test health, and reports/rolls back activation failures. It does not restart the production API or change its database.
- **AWS test installation reported successful by KC on 29-Dec-26**: `SANDBOX_VERSION=d7a8bcf2bdbc74a9622795a0eae7cc2326e1f3f5`, `SANDBOX_INSTALL=OK`, and `PRODUCTION_HEALTH=OK`; the output also confirms the test service was enabled. Proxy/config backup: `/var/tmp/kcs-sandbox-config-t8TqTVIu`. These are user-supplied terminal results, not a separate direct server inspection. Production deployment below is unchanged. Next verify browser access to `https://dispatch.leesaiker.com:8443/`, the TEST banner and test-admin login; the external 8443 firewall path and employee device use remain unverified.
- Installation, isolation boundaries, test-account handling and reset: [sandbox.md](sandbox.md).

## Previous confirmed change — crew registration by factory ticket

KC confirmed on 29-Dec-26 that the attendant should enter the unloading weighbridge ticket number, and that the system should stop generating an additional number to avoid confusion.

- Replace H-code entry with physical factory TN lookup, review and explicit per-ticket confirmation. Each original eligible attendant registers independently; retries never duplicate weight.
- New loading/unloading retains internal stock relationships but generates no public H number, no number popup and no prepared next batch on full unloading. Driver unloading no longer waits for crew to join by H code.
- Earnings continue to use uniquely matched factory settlement net weight and settlement date. Rates, company deduplication, original attribution, old-stock review and paid snapshots remain protected. Historical ticket membership is retained without recalculation.
- Source, test results and deployment limits: [crew-ticket-weight.md](crew-ticket-weight.md). KC supplied `DEPLOYMENT=OK` for production version `652414b262d0b59f8b040bab3c11fec912817501` on 29-Dec-26, with backup `/var/lib/kcs/data/backups/crew-ticket-20261229T114805Z`. Deployment is recorded from the supplied terminal result; first live employee registration remains unobserved.

## Previous confirmed change — Admin expense photo editing

KC requested on 29-Dec-26: “加上admin有权限修改照片”.

- Operations Admin and Full Administrator may add, replace or remove a current expense photo through Expenses → Edit photos. Keep at least one of receipt/payment proof. Employee and company expense records use the same rule.
- Preserve original images in protected history with operator, timestamp, reason and before/after evidence. Save only after review and confirmation; concurrent changes and repeated requests are checked.
- Office, Supervisor, Driver and Crew receive no new edit permission. Financial corrections retain their existing permission and approval rules; photo edits never alter amounts, cash float, document number, service date or attribution.
- Source and verification: [expense-photo-editing.md](expense-photo-editing.md). Production deployment must be verified separately.

## Previous confirmed change — two expense photos

Latest user confirmation on 29-Dec-26: “增加上传两张照片的能力…两张里面只要有一张就可以了”.

- A single expense has an expense-receipt slot and a payment-proof slot. Accept either one alone or both; reject neither. Do not make both mandatory.
- Employee mobile, management Employee/Admin Expenses and Cash Float entry share this rule. Existing merchant/invoice, category-specific vehicle/odometer and amount rules are unchanged.
- Both evidence types are independently viewable, filterable and included in expense exports; original one-photo records stay intact. No changes to balances, ownership or correction permissions beyond recording the one new expense.
- Additive startup columns only, with no historic data rewrite. Source publication and production deployment remain separate.

Implementation and verification: [expense-two-photos.md](expense-two-photos.md).

## Previous confirmed change — History categories

KC requested that History records all be separated by category, specifically including leave and modifications. The latest clarification was “全部都要分开”.

- History is a directory of 13 independent category pages: work memos, collection appointments, finish-work requests, leave, collection date changes, route order changes, vehicle changes, GPS changes, no-goods requests, GPS release requests, purchase corrections, sales corrections and expense corrections.
- Each category loads only its source records, retains all dates, and has its own columns, filters, sorting and export. There is no mixed All table.
- Preserve the overview's yesterday/today rule, the existing seven-day leave reminder, empty-state presentation, original records, account permissions and approval rules.
- Existing memo editing, appointment processing and finish-work review continue through their existing handlers. Newly indexed history sources are read-only; their original operational review screens remain available.
- No data migration, cargo cutover, automatic approval, deletion or income recalculation is part of this change.

Implementation, sources, permissions and verification: [history-categories.md](history-categories.md).

## Related records

- Confirmed requirements: [AGENTS.md](../AGENTS.md).
- Release changes: [CHANGELOG.md](../CHANGELOG.md).
- Archived/new cargo separation: [CARGO_CUTOVER_20261223.md](CARGO_CUTOVER_20261223.md).
- Employee earnings: [EMPLOYEE_EARNINGS.md](EMPLOYEE_EARNINGS.md).

Deployment status is separate from source publication: a main-branch commit does not establish that the AWS instance has been updated. Confirm its health and the deployment marker after publishing the built frontend and restarting the API.
