#!/usr/bin/env bash
# Run a reviewed exact release from an extracted script, not a moving branch file.
set -euo pipefail
APP=/opt/kcs-app
DB=/var/lib/kcs/data/kcs-dispatch.db
UPLOADS=/var/lib/kcs/uploads
TARGET="${EXPECTED_COMMIT:?EXPECTED_COMMIT is required}"
[[ "$TARGET" =~ ^[a-f0-9]{40}$ ]]
[[ "$(id -u)" = 0 ]]
for command in git node npm python3 systemctl curl runuser flock tar; do command -v "$command" >/dev/null; done
exec 9>/var/lock/kcs-deployment.lock
flock -n 9
[[ "$(systemctl is-active kcs-api)" = active ]]
test -f "$DB"
test -d "$UPLOADS"
test -s "$APP/dist/index.html"
test -z "$(runuser -u ubuntu -- git -C "$APP" status --porcelain --untracked-files=no)"
PREVIOUS="$(runuser -u ubuntu -- git -C "$APP" rev-parse HEAD)"
runuser -u ubuntu -- git -C "$APP" fetch origin main
runuser -u ubuntu -- git -C "$APP" cat-file -e "$TARGET^{commit}"
runuser -u ubuntu -- git -C "$APP" merge-base --is-ancestor "$PREVIOUS" "$TARGET"
runuser -u ubuntu -- git -C "$APP" merge-base --is-ancestor "$TARGET" origin/main
STAGE="$(mktemp -d /var/tmp/kcs-points-build-XXXXXX)"
chown ubuntu:ubuntu "$STAGE"
STOPPED=0
CHANGED=0
BACKUP=''
cleanup(){
 code=$?
 trap - EXIT
 set +e
 if ((code!=0 && STOPPED==1)); then
  systemctl stop kcs-api
  if ((CHANGED==1)); then
   runuser -u ubuntu -- git -C "$APP" checkout --detach "$PREVIOUS"
   runuser -u ubuntu -- npm --prefix "$APP" ci --ignore-scripts
   if [[ -s "$BACKUP/frontend.tar.gz" ]]; then tar -xzf "$BACKUP/frontend.tar.gz" -C "$APP"; fi
  fi
  systemctl start kcs-api
  echo "DEPLOYMENT=FAILED; previous code/frontend restored; database and uploads retained. BACKUP=$BACKUP" >&2
  systemctl is-active kcs-api >&2
 fi
 runuser -u ubuntu -- git -C "$APP" worktree remove --force "$STAGE/source" >/dev/null 2>&1
 rm -rf -- "$STAGE"
 exit "$code"
}
trap cleanup EXIT
runuser -u ubuntu -- git -C "$APP" worktree add --detach "$STAGE/source" "$TARGET"
runuser -u ubuntu -- npm --prefix "$STAGE/source" ci --ignore-scripts
runuser -u ubuntu -- npm --prefix "$STAGE/source" run build
test -s "$STAGE/source/dist/index.html"
# Keep production serving the old code until the build succeeds.
BACKUP="/var/lib/kcs/data/backups/employee-points-$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 700 "$BACKUP"
printf '%s\n' "$PREVIOUS" > "$BACKUP/previous-commit.txt"
printf '%s\n' "$TARGET" > "$BACKUP/target-commit.txt"
STOPPED=1
systemctl stop kcs-api
python3 - "$DB" "$BACKUP/database.sqlite" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as source,sqlite3.connect(sys.argv[2]) as backup:
    version=source.execute('SELECT MAX(version) FROM schema_meta').fetchone()[0]
    if version!=86: raise RuntimeError('Expected existing schema 86; stop for migration review')
    source.backup(backup)
    assert backup.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert not backup.execute('PRAGMA foreign_key_check').fetchall()
PY
tar -czf "$BACKUP/uploads.tar.gz" -C "$UPLOADS" .
tar -czf "$BACKUP/frontend.tar.gz" -C "$APP" dist
if [[ -f "$APP/.env.production" ]]; then cp -p "$APP/.env.production" "$BACKUP/env.production"; fi
CHANGED=1
runuser -u ubuntu -- git -C "$APP" checkout --detach "$TARGET"
runuser -u ubuntu -- npm --prefix "$APP" ci --ignore-scripts
install -d -o ubuntu -g ubuntu "$APP/dist/assets"
cp -a "$STAGE/source/dist/assets/." "$APP/dist/assets/"
# Preserve older hashed assets for already-open clients; switch index only after API checks.
systemctl start kcs-api
HEALTH=''
for _ in $(seq 1 30); do
 HEALTH="$(curl --max-time 2 --fail --silent http://127.0.0.1:8787/api/health || true)"
 [[ -n "$HEALTH" ]] && break
 sleep 1
done
[[ "$HEALTH" == *'"status":"ok"'* ]]
python3 - "$DB" <<'PY'
import sqlite3,sys
with sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True) as db:
    assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    assert not db.execute('PRAGMA foreign_key_check').fetchall()
    assert db.execute('SELECT MAX(version) FROM schema_meta').fetchone()[0]==86
    expected={'events','entries','voids','appeals','appeal_reviews','tasks','task_changes','task_cancellations','submissions','month_reviews','awards','reads'}
    names={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert all('employee_points_'+n in names for n in expected)
PY
install -o ubuntu -g ubuntu -m 644 "$STAGE/source/dist/index.html" "$APP/dist/.points-next.html"
mv -f "$APP/dist/.points-next.html" "$APP/dist/index.html"
PUBLIC="$(curl --max-time 15 --fail --silent https://dispatch.leesaiker.com/api/health)"
[[ "$PUBLIC" == *'"status":"ok"'* ]]
[[ "$(systemctl is-active kcs-api)" = active ]]
echo "EMPLOYEE_POINTS_DEPLOYMENT=OK"
echo "HEAD=$TARGET"
echo "PREVIOUS=$PREVIOUS"
echo "BACKUP=$BACKUP"
echo "HEALTH=$HEALTH"
echo "PUBLIC_HEALTH=$PUBLIC"
echo "SCHEMA=86; POINTS_POLICY=2027-v1; FORMAL_START=2027-01-01"
echo 'Open Employee Points after refreshing. Existing wages and paid snapshots are unchanged.'
