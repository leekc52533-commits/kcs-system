# Admin expense photo editing — 29-Dec-26

## Scope and verified baseline

KC requested “加上admin有权限修改照片” after confirming that two expense photos were complete. This change uses GitHub main `d83bb8e5c3851cc0bada2aeb2e2de842aea362f1`, verified against local source tree `b59f829402bacd78f3981488ee87c726507a7438`, the current confirmation, repository AGENTS.md and PROJECT_MASTER.md. Historical conversation retrieval confirmed the existing correction/approval flow; current source governs the implementation.

Expenses now has a separate **Edit photos / 修改照片 / Ubah foto** action for Operations Admin and Full Administrator. It handles both employee and company expenses. Each slot can keep its current image, replace it, add an image or remove its current image. At least one current photo must remain overall. No existing account is automatically elevated. Financial/detail corrections retain their separate full-admin access; office/supervisor/driver/crew receive no new photo-write privilege.

## Implementation and evidence

- Reuse the in-page photo picker and authenticated viewer. English, Malay and Chinese editor labels, original-photo viewing, clear removal/restore state and preview of selected replacements are provided.
- Require a specific reason and confirmation. Dirty drafts are protected on close/reload; photo processing or saving blocks dismissal and submission. Failed saves retain all selections and the same request key for an unchanged retry.
- `/api/expenses/:key/photos` checks the authenticated role against the current active database account and employment. Unknown/non-photo changes are rejected. Revisions include source metadata/details and correction history; a stale view, pending amount request or void/reversal blocks editing.
- Reuse the existing immutable `admin_expense_corrections` audit, including original source metadata, before/after details, actor from the database, timestamp, reason and request fingerprint. Photo-only changes appear in existing correction counts/history indexing. Detailed photo history is visible in the new editor.
- Authenticated `/api/expenses/:key/photos/history/:id/:side/:slot` links bind each image to its own expense and correction. Removed/replaced files are retained, never overwritten; no raw storage paths are supplied by the editor.
- Validate both images before storage. Storage or audit failure rolls back metadata and removes newly created files. An unchanged successful retry creates no additional files/audit. Photo changes never post a payment or touch amounts, cash balances, document numbers, service dates, employee attribution or original creator.
- No new schema migration is needed; this extends the existing two-photo columns and correction audit table.

## Verification

24 focused tests passed across:

- `test/adminExpensePhotos.test.mjs`: active-role grants/denials, unchanged financial permissions, employee/company add/replace/remove, last-photo guard, preserved financial fields, original history files, no double posting, idempotency, stale/pending/void rejection, malformed inputs, storage and audit rollback.
- `test/expensePhotoEditorUi.test.mjs`: all three languages, one-photo rule/restore, archive permission flag, retained failed-save drafts and stable retry key, dirty-dismissal confirmation, pending-request blocking.
- `test/expensePhotosHttp.test.mjs`: real temporary API/database sessions, denied office/supervisor/driver/crew/anonymous writes, Ops Admin edits, protected original/current image routes, revoked sessions and unchanged cash amount.
- Existing `adminExpenseCorrection`, `expensePhotos` and `expensePhotosUi` suites preserve financial correction, original creation/export and mobile behavior.

Two additional legacy tests fail identically on unchanged baseline and this change: `expenseCorrectionHttp.test.mjs` expects schema 70 while startup reports 86; `expenseCorrectionUi.test.mjs` expects the old correction-tag text without the amount-history action. They are not counted as passing. Production build and whitespace/syntax checks passed; lint has existing warnings but no new warnings in changed code. Existing bundle-size advisory remains.

## Publication and deployment

Publish frontend and API together. Source publication is not production deployment. No SSH connection or signed-in server console was available in this session, so live installation and live-account verification remain pending.

Use the established deployment procedure in `expense-two-photos.md`: back up SQLite with `scripts/predeploy.mjs`, keep the current frontend index, fast-forward source, build separately, publish hashed assets, restart `kcs-api`, verify health and atomically publish the new index. Preserve `/var/lib/kcs/uploads` and the upgraded database. Do not restore a pre-deployment database over subsequent transactions. Rolling back this UI hides the new editor but must retain photo revisions, original files and audit history.
