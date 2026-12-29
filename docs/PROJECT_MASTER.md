# KCS project register

Updated: 29-Dec-26 (Asia/Kuching).

This register links verified project requirements and implementation notes. The repository's `AGENTS.md` remains the record of previously confirmed product requirements. No separate uploaded KCS master file was found during the history-category review.

## Current confirmed change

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
