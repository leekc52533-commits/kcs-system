#!/usr/bin/env bash
# Separate test installation. Never restarts kcs-api or uses its data/.env.
set -Eeuo pipefail
umask 027
stage=prerequisites
transaction_started=0
proxy_changed=0
staging=
caddy_candidate=
prepare_dir=
fail(){ echo "ERROR: $*" >&2; exit 1; }
on_exit(){
 code=$?
 trap - EXIT ERR INT TERM
 set +e
 if [[ $code != 0 ]]; then
  echo "SANDBOX_INSTALL=FAILED stage=$stage exit=$code" >&2
  if [[ $transaction_started == 1 ]]; then rollback; fi
 fi
 [[ -z $staging ]] || rm -rf -- "$staging"
 [[ -z $caddy_candidate ]] || rm -f -- "$caddy_candidate"
 [[ -z $prepare_dir ]] || echo "Installation diagnostics/config backup: $prepare_dir"
 exit "$code"
}
trap on_exit EXIT
trap 'echo "ERROR: Installation stopped at line $LINENO (stage=$stage)." >&2' ERR
trap 'exit 130' INT
trap 'exit 143' TERM
[[ $EUID == 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
: "${EXPECTED_COMMIT:?Set EXPECTED_COMMIT to the reviewed full commit SHA}"
[[ $EXPECTED_COMMIT =~ ^[a-f0-9]{40}$ ]] || fail 'EXPECTED_COMMIT must be the full 40-character revision.'
command -v flock >/dev/null || fail 'Missing required command: flock'
exec 9>/run/lock/kcs-sandbox-install.lock
flock -n 9 || { echo 'Another test installation is running.' >&2; exit 1; }
source_repo=/opt/kcs-app
install_root=/opt/kcs-sandbox
state_root=/var/lib/kcs-sandbox
nginx_file=/etc/nginx/conf.d/kcs-sandbox.conf
caddy_file=/etc/caddy/Caddyfile
unit_file=/etc/systemd/system/kcs-sandbox.service
for command in node npm systemctl python3 git curl runuser ss; do
 command -v "$command" >/dev/null || fail "Missing required command: $command"
done
node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)' || fail 'Node.js 24 or newer is required.'
if systemctl is-active --quiet caddy; then
 command -v caddy >/dev/null || fail 'Caddy service is active but its command is missing.'
 proxy=caddy
elif systemctl is-active --quiet nginx; then
 command -v nginx >/dev/null || fail 'Nginx service is active but its command is missing.'
 proxy=nginx
else
 fail 'No supported active HTTPS service found (Caddy or Nginx). Do not install a second web server.'
fi
echo "HTTPS_PROXY=$proxy"
node_path=$(command -v node)
[[ $node_path == /usr/bin/node || $node_path == /usr/local/bin/node ]] || { echo 'Node 24 must be installed in /usr/bin or /usr/local/bin for the isolated service.' >&2; exit 1; }
[[ -d $source_repo/.git ]] || { echo 'Expected existing /opt/kcs-app Git checkout.' >&2; exit 1; }
repo_owner=$(stat -c %U "$source_repo")
resolved=$(runuser -u "$repo_owner" -- git -C "$source_repo" rev-parse "$EXPECTED_COMMIT^{commit}")
[[ $resolved == "$EXPECTED_COMMIT" ]] || fail 'Requested revision could not be verified.'
if ! systemctl is-active --quiet kcs-sandbox; then
 if ss -H -ltn | awk '{print $4}' | grep -Eq ':(8443|8788)$'; then echo 'A test port is already occupied; no configuration changed.' >&2; exit 1; fi
fi
available_kb=$(df -Pk /opt | awk 'NR==2 {print $4}')
[[ $available_kb -ge 2097152 ]] || { echo 'At least 2 GiB free space is required before building the test copy.' >&2; exit 1; }
stage=proxy-preflight
prepare_dir=$(mktemp -d /var/tmp/kcs-sandbox-config-XXXXXXXX)
chmod 700 "$prepare_dir"
production_health(){
 curl --noproxy '*' --max-time 15 -fsS --resolve dispatch.leesaiker.com:443:127.0.0.1 https://dispatch.leesaiker.com/api/health |
  python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["status"]=="ok" and d["service"]=="kcs-api"'
}
production_health || fail 'Production HTTPS health check failed before installation; no service/configuration changed.'
production_pid=$(systemctl show kcs-api -p MainPID --value)
if [[ $proxy == caddy ]]; then
 [[ -f $caddy_file && ! -L $caddy_file ]] || fail 'Expected a regular /etc/caddy/Caddyfile; review custom configuration first.'
 # Refuse API-only/custom-path services rather than reload an unrelated file.
 for property in ExecStart ExecReload; do
  systemctl show caddy -p "$property" --value | python3 -c '
import re,sys
s=sys.stdin.read()
if "--resume" in s or not re.search(r"--config(?:=|\s+)/etc/caddy/Caddyfile(?:\s|;|$)",s):
 sys.exit("Caddy service must start/reload /etc/caddy/Caddyfile; review custom service first.")'
 done
 caddy_user=$(systemctl show caddy -p User --value)
 caddy_user=${caddy_user:-root}
 id "$caddy_user" >/dev/null
 cp -p "$caddy_file" "$prepare_dir/Caddyfile.before"
 runuser -u "$repo_owner" -- git -C "$source_repo" show "$EXPECTED_COMMIT:scripts/sandbox-caddy.py" > "$prepare_dir/sandbox-caddy.py"
 runuser -u "$repo_owner" -- git -C "$source_repo" show "$EXPECTED_COMMIT:scripts/sandbox.Caddyfile" > "$prepare_dir/sandbox.Caddyfile"
 caddy_candidate=$(mktemp /etc/caddy/.kcs-sandbox-Caddyfile.XXXXXXXX)
 cp -p "$caddy_file" "$caddy_candidate"
 python3 "$prepare_dir/sandbox-caddy.py" render "$caddy_file" "$prepare_dir/sandbox.Caddyfile" "$caddy_candidate"
 # Candidates live beside the original so relative imports keep their meaning.
 runuser -u "$caddy_user" -- caddy adapt --config "$caddy_file" --adapter caddyfile > "$prepare_dir/before.json"
 runuser -u "$caddy_user" -- caddy adapt --config "$caddy_candidate" --adapter caddyfile > "$prepare_dir/after.json"
 python3 "$prepare_dir/sandbox-caddy.py" verify "$prepare_dir/before.json" "$prepare_dir/after.json" "$caddy_file" "$caddy_candidate"
 # Refuse unsaved/API-only changes and nonstandard admin endpoints.
 python3 - "$prepare_dir/before.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1])); admin=d.get('admin',{})
if admin.get('disabled') or admin.get('listen','localhost:2019') not in ('localhost:2019','127.0.0.1:2019'):
 sys.exit('Custom Caddy admin endpoint requires review; nothing installed.')
PY
 curl --noproxy '*' --max-time 10 -fsS http://localhost:2019/config/ > "$prepare_dir/live.json"
 python3 "$prepare_dir/sandbox-caddy.py" live "$prepare_dir/before.json" "$prepare_dir/live.json"
 # Validate under the service user, avoiding root-owned Caddy logs/storage.
 runuser -u "$caddy_user" -- caddy validate --config "$caddy_candidate" --adapter caddyfile
else
 nginx -t
# Read certificate paths from the existing HTTPS server, never certificate contents.
cert_paths=$(nginx -T 2>/dev/null | python3 -c '
import re,sys
s=re.sub(r"#[^\n]*", "",sys.stdin.read()); found=set()
for m in re.finditer(r"\bserver\s*\{",s):
 i=m.end(); depth=1; j=i
 while j<len(s) and depth:
  depth += (s[j]=="{")-(s[j]=="}"); j+=1
 block=s[i:j-1]
 if not re.search(r"server_name\s+[^;]*\bdispatch\.leesaiker\.com\b",block) or not re.search(r"listen\s+(?:[^;\s]*:)?443(?:\s|;)",block): continue
 cert=re.search(r"\bssl_certificate\s+([^;]+);",block); key=re.search(r"\bssl_certificate_key\s+([^;]+);",block)
 if cert and key: found.add((cert[1].strip().strip(chr(34)),key[1].strip().strip(chr(34))))
 if len(found)!=1: continue
if len(found)!=1: sys.exit("Cannot uniquely identify production TLS certificate paths; no test configuration installed.")
print("\n".join(next(iter(found))))
')
cert_path=$(head -n1 <<<"$cert_paths")
key_path=$(tail -n1 <<<"$cert_paths")
for tls_path in "$cert_path" "$key_path"; do
 [[ $tls_path =~ ^/[a-zA-Z0-9_./-]+$ && -f $tls_path ]] || { echo 'Unsupported or missing TLS path.' >&2; exit 1; }
done
fi
managed_files=("$unit_file")
[[ $proxy != nginx ]] || managed_files+=("$nginx_file")
for managed in "${managed_files[@]}"; do
 [[ ! -L $managed ]] || fail "Refusing symlink: $managed"
 if [[ -e $managed ]] && ! head -n1 "$managed" | grep -qx '# KCS isolated sandbox managed v1'; then echo "Refusing unmanaged file: $managed" >&2; exit 1; fi
done
if [[ -e $install_root ]] && [[ ! -f $install_root/.kcs-sandbox-install ]]; then echo 'Refusing unmarked install directory.' >&2; exit 1; fi
if [[ -L $install_root || -L $state_root ]]; then echo 'Sandbox roots must not be symlinks.' >&2; exit 1; fi
if [[ -d $state_root && ! -f $state_root/.sandbox ]] && [[ -n $(ls -A "$state_root") ]]; then echo 'Refusing unmarked data directory.' >&2; exit 1; fi
stage=build
if ! id kcs-sandbox >/dev/null 2>&1; then useradd --system --user-group --home-dir "$state_root" --shell /usr/sbin/nologin kcs-sandbox; fi
[[ $(id -u kcs-sandbox) != 0 && $(id -nG kcs-sandbox) == kcs-sandbox ]] || { echo "Test user must have only its own unprivileged group." >&2; exit 1; }
install -d -m 755 "$install_root" "$install_root/releases"
touch "$install_root/.kcs-sandbox-install"
install -d -o kcs-sandbox -g kcs-sandbox -m 700 "$state_root"
staging=$(mktemp -d "$install_root/releases/build-XXXXXXXX")
chown "$repo_owner" "$staging"
runuser -u "$repo_owner" -- git -C "$source_repo" archive "$EXPECTED_COMMIT" | tar -x -C "$staging"
chown -R "$repo_owner" "$staging"
runuser -u "$repo_owner" -- bash -e -c 'cd "$1"; npm ci --no-audit --no-fund; VITE_KCS_SANDBOX=1 npm run build' -- "$staging"
[[ -s $staging/dist/index.html && -f $staging/scripts/sandbox.mjs ]] || fail 'Test build is incomplete.'
printf '%s\n' "$EXPECTED_COMMIT" > "$staging/SOURCE_COMMIT"
printf '%s\n' 'kcs-isolated-sandbox-v1' > "$staging/dist/sandbox-build.txt"
chown -R root:root "$staging"
chmod -R a+rX "$staging"
release="$install_root/releases/${EXPECTED_COMMIT}-$(date -u +%Y%m%dT%H%M%SZ)"
mv "$staging" "$release"
# The launcher initializes an empty namespace and random passwords; no production files copied.
runuser -u kcs-sandbox -- env KCS_SANDBOX_ROOT="$state_root" "$node_path" "$release/scripts/sandbox.mjs" --init
backup_dir=$prepare_dir
[[ $proxy != nginx || ! -e $nginx_file ]] || cp -a "$nginx_file" "$backup_dir/nginx.conf"
[[ ! -e $unit_file ]] || cp -a "$unit_file" "$backup_dir/service"
previous=$(readlink "$install_root/current" || true)
was_active=$(systemctl is-active kcs-sandbox 2>/dev/null || true)
was_enabled=$(systemctl is-enabled kcs-sandbox 2>/dev/null || true)
rollback(){
 echo "Restoring test service/proxy configuration. Backup: $backup_dir" >&2
 systemctl stop kcs-sandbox 2>/dev/null || true
 if [[ $proxy_changed == 1 && $proxy == caddy ]]; then
  if cmp -s "$caddy_file" "$backup_dir/Caddyfile.installed"; then
   restore_file=$(mktemp /etc/caddy/.kcs-sandbox-restore.XXXXXXXX)
   cp -p "$backup_dir/Caddyfile.before" "$restore_file" && mv -f "$restore_file" "$caddy_file"
   systemctl reload caddy || echo 'ERROR: Caddy rollback reload failed; use the saved backup for recovery.' >&2
  else
   echo 'ERROR: Caddyfile changed concurrently; preserved it. Manual recovery required using the saved backup.' >&2
  fi
 elif [[ $proxy == nginx ]]; then
  if [[ -f $backup_dir/nginx.conf ]]; then cp -a "$backup_dir/nginx.conf" "$nginx_file"; else rm -f "$nginx_file"; fi
  nginx -t && systemctl reload nginx
 fi
 if [[ -f $backup_dir/service ]]; then cp -a "$backup_dir/service" "$unit_file"; else rm -f "$unit_file"; fi
 if [[ -n $previous ]]; then ln -sfn "$previous" "$install_root/current"; else rm -f "$install_root/current"; fi
 systemctl daemon-reload
 if [[ $was_active == active ]]; then systemctl start kcs-sandbox || true; fi
 if [[ $was_enabled != enabled ]]; then systemctl disable kcs-sandbox 2>/dev/null || true; fi
 production_health || echo 'ERROR: Production health check needs attention after rollback.' >&2
}
stage=activation
if [[ $proxy == caddy ]]; then
 cmp -s "$caddy_file" "$backup_dir/Caddyfile.before" || fail 'Caddyfile changed during build; retry after reviewing it.'
 runuser -u "$caddy_user" -- caddy adapt --config "$caddy_file" --adapter caddyfile > "$prepare_dir/disk-now.json"
 python3 "$prepare_dir/sandbox-caddy.py" live "$prepare_dir/before.json" "$prepare_dir/disk-now.json"
 runuser -u "$caddy_user" -- caddy adapt --config "$caddy_candidate" --adapter caddyfile > "$prepare_dir/candidate-now.json"
 python3 "$prepare_dir/sandbox-caddy.py" live "$prepare_dir/after.json" "$prepare_dir/candidate-now.json"
 curl --noproxy '*' --max-time 10 -fsS http://localhost:2019/config/ > "$prepare_dir/live-now.json"
 python3 "$prepare_dir/sandbox-caddy.py" live "$prepare_dir/before.json" "$prepare_dir/live-now.json"
fi
transaction_started=1
cat > "$unit_file" <<UNIT
# KCS isolated sandbox managed v1
[Unit]
Description=KCS isolated employee test system
After=network.target
[Service]
Type=simple
User=kcs-sandbox
Group=kcs-sandbox
WorkingDirectory=/opt/kcs-sandbox/current
ExecStart=$node_path /opt/kcs-sandbox/current/scripts/sandbox.mjs
Environment=KCS_SANDBOX_ROOT=/var/lib/kcs-sandbox
Environment=KCS_API_PORT=8788
Environment=KCS_SANDBOX_ORIGIN=https://dispatch.leesaiker.com:8443
Environment=KCS_HTTPS=1
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/kcs-sandbox
InaccessiblePaths=-/opt/kcs-app -/var/lib/kcs
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAddressDeny=any
IPAddressAllow=localhost
CapabilityBoundingSet=
ProtectKernelTunables=true
ProtectControlGroups=true
MemoryMax=768M
CPUQuota=50%
TasksMax=128
[Install]
WantedBy=multi-user.target
UNIT
if [[ $proxy == nginx ]]; then
cat > "$nginx_file" <<NGINX
# KCS isolated sandbox managed v1
server {
 listen 8443 ssl;
 server_name dispatch.leesaiker.com;
 ssl_certificate $cert_path;
 ssl_certificate_key $key_path;
 root /opt/kcs-sandbox/current/dist;
 client_max_body_size 30m;
 add_header X-KCS-Environment sandbox always;
 add_header X-Content-Type-Options nosniff always;
 add_header Referrer-Policy same-origin always;
 add_header Cache-Control "no-store" always;
 add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;
 location /api/ {
  proxy_pass http://127.0.0.1:8788;
  proxy_set_header Host \$host;
  proxy_set_header X-Forwarded-Proto https;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_read_timeout 120s;
 }
 location / { try_files \$uri \$uri/ /index.html; }
}
NGINX
fi
ln -sfn "$release" "$install_root/current"
[[ $proxy != nginx ]] || nginx -t
systemctl daemon-reload
systemctl restart kcs-sandbox
ready=0
for attempt in $(seq 1 30); do
 if curl --noproxy '*' --max-time 5 -fsS http://127.0.0.1:8788/api/environment 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["mode"]=="sandbox" and d["origin"]=="https://dispatch.leesaiker.com:8443"' 2>/dev/null; then ready=1; break; fi
 sleep 1
done
[[ $ready == 1 ]] || fail 'Test API did not become ready; inspect journalctl -u kcs-sandbox.'
stage=https-activation
if [[ $proxy == caddy ]]; then
 cmp -s "$caddy_file" "$backup_dir/Caddyfile.before" || fail 'Caddyfile changed before activation; no proxy reload attempted.'
 cp -p "$caddy_candidate" "$backup_dir/Caddyfile.installed"
 proxy_changed=1
 mv -f "$caddy_candidate" "$caddy_file"
 caddy_candidate=
 systemctl reload caddy
else
 systemctl reload nginx
fi
stage=health-checks
curl --noproxy '*' --retry 5 --retry-connrefused --retry-delay 2 --max-time 15 -fsS --resolve dispatch.leesaiker.com:8443:127.0.0.1 https://dispatch.leesaiker.com:8443/sandbox-build.txt | grep -qx 'kcs-isolated-sandbox-v1'
curl --noproxy '*' --max-time 15 -fsS --resolve dispatch.leesaiker.com:8443:127.0.0.1 https://dispatch.leesaiker.com:8443/api/environment | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["mode"]=="sandbox" and d["origin"]=="https://dispatch.leesaiker.com:8443"'
production_health || fail 'Production HTTPS health check failed after proxy reload.'
[[ $(systemctl show kcs-api -p MainPID --value) == "$production_pid" ]] || fail 'Production API process changed during installation; investigate before declaring success.'
systemctl enable kcs-sandbox >/dev/null
transaction_started=0
echo 'PRODUCTION_HEALTH=OK'
printf '\nSANDBOX_VERSION=%s\nSANDBOX_INSTALL=OK\nURL=https://dispatch.leesaiker.com:8443/\n' "$EXPECTED_COMMIT"
echo 'AWS security group must allow TCP 8443 for your test devices. Passwords: sudo cat /var/lib/kcs-sandbox/accounts.txt'
echo 'Production kcs-api and its database were not modified.'
