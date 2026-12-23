# Cargo cutover — 23 December 2026

Status: prepared implementation; this document is not evidence of production deployment or data migration.

## Confirmed behavior

Keep every historical batch, membership, unloading source, photo, original number and paid earnings snapshot. Operational archiving is separate from `closed` (fully unloaded). Archive batches collected before 23-Dec-26, including historical prepared codes. Existing same-day records are not recreated or automatically reassigned.

KC clarified that old stock exists and should not obstruct today's new work. Therefore archived stock **does not block a new current batch for that vehicle**. It remains visible as old stock awaiting delivery or verification. Later delivery uses the corresponding original batch, actual delivery date and actual original collection participants, with a supervisor's explicit review. Do not record stock as empty or paid merely to permit a new batch. Different people's loads must not be silently combined.

Normal confirmation accepts only today's nonarchived active batch with the same driver, and requires eligible attendants to have confirmed participation. A normalized TN is unique across all cargo tickets, matching the established earnings rule. Closed/archived, cross-day, or different-driver tickets use the review form. Review retains original source attribution and appends corrections, preserves source UL number/date/photo, stores actual delivery date separately, and blocks a ticket included in a paid snapshot. Settlement-date earnings periods remain unchanged. Post-cutover tickets attached to archived batches cannot be paid before attribution review.

Daily active loads and pending weigh tickets require an item-level reason. Supervisor-approved carry-over becomes a separate old batch; it does not block new collection. A missing ticket remains pending, without fabricated weight or payment. New unresolved records invalidate the daily clearance. These cargo checks complement the existing per-customer reasons; finish-work approval itself still has no allocation step.

## Deployment and backup

1. Deploy the reviewed code/build using the existing deployment process. Startup only creates additive tables/indexes; it **does not apply the cutoff**. Confirm current production commit and take the ordinary deployment backup first.
2. Stop `kcs-api` and all other database/upload writers for the maintenance window. Take an exclusive deployment lock. Obtain the actual database and uploads paths from the service configuration, not from this document's examples.
3. Preview using Node 24 or newer:

   ```sh
   node scripts/cargo-cutover-20261223.mjs --db /actual/data/kcs-dispatch.db
   ```

4. Review affected batches and ticket IDs against actual photos and stock. The preview reports a revision; it changes whenever its source data changes. Do not infer the collection team solely from today's employee role.
5. Apply the **same reviewed revision**, supplying a new backup directory outside uploads:

   ```sh
   node scripts/cargo-cutover-20261223.mjs \
     --db /actual/data/kcs-dispatch.db \
     --uploads /actual/data/uploads \
     --backup /actual/backups/cargo-cutover-20261223 \
     --revision REVIEWED_REVISION \
     --actor 'Reviewing administrator' \
     --maintenance-stopped --apply
   ```

The command verifies SQLite integrity/foreign keys, requires all recorded ticket photos, copies the entire uploads tree, verifies copied bytes, and stores a restricted manifest with the original records and SHA-256 backup hashes. It rejects symlinks, existing backup destinations, changed sources and repeated application. Schema/index changes and archival run in one transaction after the backup. A failed archive rolls back; the backup is retained.

6. Restart the service. Check one historical active batch retains its status and participants; today's new batch can start independently; normal selects exclude history; old-stock review accepts history; paid snapshots are unchanged. In Unloading Records, management can review pending stock, late-ticket requests, daily exceptions and affected existing tickets. Mobile Weight shows the same scoped forms.
7. Correct existing wrongly linked current tickets only after reading their photos and verifying their actual collection team. The previously observed TN159212 is an investigation lead, **not an instruction to automatically assign a driver or attendant**. Its source photo/date alone does not prove every participant.

## Rollback

Before reopening writes, a failed rollout can restore **both** the pre-cutover database and the matching old application version, plus uploads from the verified backup when needed. Stop writers during restore; preserve the failed state for investigation. Do not run the old application against a cutover database: its batch queries do not distinguish archived current-status rows. After new business writes, do not restore an old snapshot without a reviewed reconciliation of those writes.

## Validation

New tests cover old-stock/new-load coexistence; preservation of proofs, original links and payments; stale plan and audit rollback; supervised old delivery and full/partial behavior; normalized duplicate TN rejection; access restrictions; paid-source refusal; individual daily reasons; no fabricated confirmation; old-schema preview stability; existing-ticket reassignment; backup completeness and missing-proof refusal; multilingual forms, retained drafts and preview read-only behavior. In-memory training has its own review queue and never calls live review APIs.

Existing baseline tests have known unrelated failures: two date-format expectations, a preview fixture missing `completion_outcome`, a legacy billing fixture missing `driver_arrangement_requests`, and two obsolete static UI assertions. They also fail on unmodified commit e923891. The earnings detail `language` ReferenceError was reproduced on that baseline and fixed in this change.
