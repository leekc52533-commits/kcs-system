# Crew registration by factory ticket — 29-Dec-26

## Confirmed scope and baseline

KC first requested review before changing attendant weight registration, then confirmed: “是的把旧有的系统自动生成的号删除系统不需要再生成一个号码,以免混乱”. The reviewed proposal uses the physical factory TN number instead of the H batch code. Current source was verified against GitHub main `dd08c05d064b09c0dcd400b1b9813d492294efb0`, equivalent local baseline `2e4ba15` and tree `118d21fbce7dcf0f013ee4cdb144cf93fb01b942`, repository requirements and the project register.

## Behavior

1. The driver saves and confirms the unloading ticket, including the actual factory TN. Prior crew H-code joining is no longer required.
2. An original eligible attendant opens Weight → Register ticket weight, enters TN and reviews collection/unloading dates, plate, driver, ticket weight and any matched settlement net weight.
3. Explicit confirmation registers only that ticket for the authenticated attendant. Split unloading requires each ticket to be registered. Retrying the same employee/ticket is idempotent; two eligible attendants can each receive the full weight.
4. Missing/unrecorded tickets and unrelated employees cannot register. Duplicated TNs, changed source revisions, pending attribution reviews and already-paid periods are blocked with translated explanations.
5. Earnings keep existing net settlement weights, rates, settlement-date periods, company deduplication and immutable paid snapshots. Eligible but unregistered tickets appear as pending in that employee's detail and prevent incomplete payment.

New loads have a null public code. There are no H-code notifications, suffix/date entry, H-code lookup/join or automatic next prepared load after full unloading. A later collection still opens its own internal load to retain inventory/attribution safeguards. Existing H strings remain only in historical stored data; affected screens use plate, dates, driver and actual tickets. UL unloading-document and sales-settlement identities remain unchanged.

## Data and permissions

- Additive, repeatable startup creation of `cargo_ticket_crew_sources` and `cargo_ticket_crew_claims`, immutable by database triggers. No schema version bump or destructive migration. Startup creates empty tables; it does not migrate old tickets or apply cargo cutover.
- Each newly confirmed ticket snapshots original eligible crew. The original driver remains associated through existing load membership. Pre-upgrade confirmed tickets without a source keep their original batch members and historical earnings.
- An approved attribution change for a new-format ticket appends a new participation source; old claims remain evidence but do not count against the new attribution. Existing old-format attribution reviews retain their prior semantics. Old-stock management review, daily item reasons and approvals remain in place.
- Crew APIs accept identity only from the active session. Read-only manager preview allowlists the list/lookup GETs and rejects claims. Retired H-code lookup/join return 410 so old cached clients cannot silently keep using the old registration path.
- Source revision review, claim insert and audit commit atomically. No payment/cash ledger write occurs during registration. Updating display labels/plates does not change historical daily-review revision hashes.
- English, Malay and Chinese UI/errors; failed saves retain entered number/confirmation. The shared training page offers the real registration component against in-memory tickets, with no network/storage/GPS fallback.

## Verification

The focused cargo/crew, earnings, preview and simulation service/HTTP/UI regressions passed. The expanded run covered 90 tests: 82 passed and 8 failed identically on the unchanged baseline. A subsequently added daily-review revision regression also passed (10/10 cargo-control tests).

The unchanged failures are: previous-period dialog date-format expectation in `earningsUi`; missing fixture column `completion_outcome` in `employeePreview`; three income-notification fixture failures (including missing `bill_number`); missing leave-list mock data in `incomeUpdatesUi`; old attachment-link expectation in `unloadingArchiveUi`; and old navigation-source assertion in `unloadingWeightV45`. These are not counted as passing. Baseline reproduction ran the same six files at `2e4ba15`: 12 passed / 8 failed. No unrelated implementation or fixture repairs were included.

New checks cover normalized TNs and leading zeros, later registration after assignments change, role/employee isolation, revoked sessions, immutable claims and audit rollback, per-ticket split weight, two crew with company deduplication, historical paid snapshots, paid-period/stale/pending rejection, attribution-source replacement, no new H generation, old-code retirement, three-language confirmation/retry UI, read-only preview, simulation reset and daily-review revision compatibility. Production frontend build and whitespace/syntax checks passed; existing bundle-size advisory remains.

## Publication and deployment

KC supplied the production terminal result on 29-Dec-26:

- `VERSION=652414b262d0b59f8b040bab3c11fec912817501`
- `BACKUP=/var/lib/kcs/data/backups/crew-ticket-20261229T114805Z`
- `DEPLOYMENT=OK`

The provided deployment script emits OK only after the pinned source version, active service, local/public health responses, SQLite integrity and both new crew tables pass its checks. Record this as user-reported successful production deployment; the assistant did not directly operate or inspect the server. A real employee's first TN registration has not yet been observed. The backup timestamp is 29-Dec-26 19:48:05 Asia/Kuching (11:48:05 UTC).

Publish API and frontend together using the established production backup/build/restart process documented in `expense-two-photos.md`. Preserve database/uploads, historical H strings, claim/source tables and audit evidence. Verify `kcs-api` health, deployment marker and a controlled crew ticket registration before reporting live completion. Existing employee browser tabs should refresh to use the new TN entry.

Do not roll back to the old earnings implementation after new ticket registrations without a reviewed compatibility plan: that implementation does not understand per-ticket crew claims. Never restore an old database over subsequent business transactions.
