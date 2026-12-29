# Independent History categories — 29-Dec-26

Base production source reviewed: `74120f9a991fbb6d440701b0eaa999109d20ff74`.

History previously fetched work memos, appointments and finish-work requests together. It now opens a category directory. Each entry navigates to `?page=work-history&tab=<category>` with its own title, source request, column storage key, table and export. The in-page back action returns to the directory; appointment processing returns to the appointment category. Fresh management login still opens Overview.

## Sources and access

| Category | Source | Access |
| --- | --- | --- |
| Work memos | Existing `/api/work-memos` | Existing management access and edit/complete rules |
| Collection appointments | Existing `/api/special-requests` | Existing management access and processing rules |
| Finish-work requests | Existing `/api/dispatch/work-close?scope=all` | Existing management access; pending, reviewed and unreported items |
| Leave | `leave_requests` | Full administrators, operations administrators and supervisors |
| Collection date changes | `driver_date_requests`; related system-review status | Existing dispatch management roles |
| Route order changes | Order-kind `driver_arrangement_requests`; direct order audits | Existing dispatch management roles |
| Vehicle changes | `customer_transfer_requests`; explicit vehicle assignment/transfer/handover audits | Existing dispatch management roles |
| GPS changes | Branch GPS events in `master_change_history` | Existing `gps_review` permission |
| No-goods requests | No-goods-kind `driver_arrangement_requests` | Existing dispatch management roles |
| GPS release requests | `gps_arrival_requests` | Existing dispatch management roles |
| Purchase corrections | Immutable `purchase_bill_corrections` | Authenticated and currently active full administrator |
| Sales corrections | `sales_settlement_audit`, excluding initial creation | Existing management sales access |
| Expense corrections | Correction requests, legacy amount audits and full-admin corrections | Existing expense correction access; full snapshots only for full administrators |

`GET /api/work-history` returns authorized category keys. `GET /api/work-history/:category` enforces permissions again before querying new read-only sources. The original three categories retain their original authorized APIs and mutation handlers. Unknown/combined categories are rejected. Missing optional display joins retain historical rows.

Only whitelisted business fields are returned from snapshots; storage paths, tokens and raw JSON are excluded. Expense rows use document numbers where available. Approved amount requests and their linked audit are shown once; a full administrator sees the full correction instead of its duplicate amount sub-audit. Other authorized staff retain the permitted amount-only view.

## Presentation and preserved behavior

- Complete Chinese, English and Malay category labels and column captions; official names remain unchanged.
- Asia/Kuching conversion for timestamp dates and `dd-mmm-yy` display, including dates inside snapshots.
- Shared table header filters/sort, independent column preferences and bottom horizontal scrolling.
- Render 100 matching rows per page; filters/sort and export operate on the complete category result, not the visible page.
- No empty reminder text; the existing overview remains limited to yesterday/today, while seven-day leave stays unchanged.
- No new approval behavior: memo drafts and failed saves are preserved, finish-work uses its existing version check, and reviewed records are not made editable.

## Verification

- Service tests cover category separation, all dates/statuses, role boundaries, revoked full-admin grants, immutable reads, optional legacy display joins, safe financial snapshots and duplicate audit suppression.
- HTTP tests cover unauthenticated/employee denial, metadata visibility, category permission enforcement and every new source against the startup schema with the existing production v28 execution columns applied to the test fixture.
- UI tests cover all three languages, separate source fetching, directory navigation, titles/URLs/back behavior, independent column settings, large-category pagination, original memo drafts and finish-work approval.
- Existing overview, seven-day leave and work-close regression tests are retained.
- The older full-app language test fixture was updated to supply the current personal menu and empty list response shapes; no production menu behavior changed to accommodate the test.

Validation completed on 29-Dec-26: all 60 targeted tests passed; production build, JavaScript syntax checks and whitespace checks passed. Existing bundle-size and Fast Refresh constant-export warnings remain non-blocking.

## Deployment

Code-only frontend/API deployment; no database migration or cargo reset. Build into a separate output directory, publish hashed assets, restart `kcs-api`, verify `/api/health`, then replace `dist/index.html` atomically. Keep the previous index for rollback. Verify History categories with a full administrator and a restricted office account after deployment.
