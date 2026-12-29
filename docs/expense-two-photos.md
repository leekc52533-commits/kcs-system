# Expenses: two independent evidence photos — 29-Dec-26

## Confirmed scope and sources

KC confirmed that the purpose is to attach both an expense receipt (for example, a fuel invoice) and proof of payment to one expense. At least one photo is required overall. Neither individual slot is compulsory.

Reviewed source: GitHub main `1d661d8763e1b437a0340e5d985445d1d8961e6c`, the current conversation, `AGENTS.md` and `docs/PROJECT_MASTER.md`. The isolated checkout matched that commit's source tree before editing. The latest confirmation supersedes the previous receipt-only requirement.

| Receipt | Payment proof | Result |
| --- | --- | --- |
| Present | Empty | Accept |
| Empty | Present | Accept |
| Present | Present | Accept as one expense |
| Empty | Empty | Reject without posting |

## Implementation

- `ExpensePhotoFields` reuses the shared in-page camera, gallery, compression, preview, replacement and removal controls. It aggregates the two processing states. English, Malay and Chinese labels explain the one-of-two rule.
- Mobile Cash Float expenses, management Employee/Admin Expenses and the Cash Float expense shortcut serialize both optional fields safely. Failed submissions retain both selected photos. Receipt OCR still uses only the receipt slot and never replaces manually entered values.
- Existing `proof` remains the expense receipt. `paymentProof` is separate. The database gains nullable `payment_proof_storage_key`, `payment_proof_original_name`, `payment_proof_content_type` and `payment_proof_size_bytes` columns on employee and admin expense tables. The startup schema helper is additive and repeatable; legacy receipt columns and files are unchanged.
- Both images are validated before file creation. Second-file write errors and database failures clean up all new files. The expense and its details/document number are one transaction; attaching two photos never creates two expenses or charges.
- Expenses and vehicle Expenses have separate receipt/payment columns. Cash Float and full-admin correction dialogs expose both. Payment-proof requests use the existing authorized expense endpoint family and the authenticated in-page viewer. Employee access is not widened.
- Expense export preserves original bytes and embeds reduced copies of both images, labelled with expense number and evidence type. Existing receipt-sheet name and JPEG/PNG conversion/fallback behavior remain compatible; WebP evidence retains the existing view-in-system fallback.
- The original financial correction controls cannot edit receipt/payment files. The subsequently requested separate Admin photo editor is documented in [expense-photo-editing.md](expense-photo-editing.md). Source snapshots and revision checks include the new metadata. Original financial ownership, service dates, fixed payment method and approval/audit rules are preserved.
- The shared mobile simulator now offers expense entry with both simulated photo slots. Records and balances stay in memory and clear on reset; it makes no real camera, storage, financial or network writes.

## Verification

- Service tests cover all three accepted combinations for employee/admin expenses, missing/invalid photos, second-file failure, database rollback, legacy upgrades, filters, export image counts and single financial posting.
- HTTP tests use a temporary server/database and exercise actual employee and office expense POSTs, both protected image routes, original bytes, role denial, anonymous/revoked sessions, and evidence preservation through an audited amount correction.
- UI tests cover all languages, either/both/neither photo states, mobile and management serialization, failed-save retry, successful clearing and simulated isolation. Existing live camera, compression, authenticated viewer, correction, archive and simulator regression tests are retained.
- The obsolete source-text test enforcing a mandatory receipt was replaced by behavioral coverage in `expensePhotosUi.test.mjs`; the server rejection test now covers the absence of both photos.
- Broader legacy suites have 10 pre-existing failures reproduced on the unchanged base checkout: stale employee-button text, correction-tag text, wrapped workbook caption, four unrelated camera/operational fixtures, two historical vehicle-state expectations, and the former inline expense-date toolbar. These are recorded separately and are not represented as passing release checks.

Release checks completed: 58 focused service/HTTP/UI/regression tests plus 12 live-camera/legacy-expense tests passed (70 total). Production build, JavaScript syntax and whitespace checks passed. Existing non-blocking lint and bundle-size warnings remain.

## Deployment and rollback

Deploy frontend and API together. Take a fresh SQLite backup with `scripts/predeploy.mjs`, retain the existing frontend index, fast-forward to the reviewed release commit, build into a separate directory, copy hashed assets, restart `kcs-api`, verify `/api/health`, and atomically publish the new index. The server adds the nullable columns automatically; do not manually reset or delete records. Existing uploads must remain in `/var/lib/kcs/uploads`.

Production paths verified from KC's terminal records: `/opt/kcs-app`, database `/var/lib/kcs/data/kcs-dispatch.db`, service `kcs-api`, URL `https://dispatch.leesaiker.com`.

Rolling back to an older frontend hides the new photo slot. Older backend versions also lack the payment-proof endpoint and can misreport payment-only expenses as missing receipts. Retain the upgraded database and all uploads; do not drop the added columns or restore a pre-deployment database over subsequent transactions. Prefer correcting the deployment and rolling forward if new expenses have already been recorded.

Publishing source to main does not establish that AWS is updated. Verify the deployment marker and one authorized two-photo expense view on the live site after deployment.
