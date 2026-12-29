#!/usr/bin/env bash
# Separate test installation. Never restarts kcs-api or uses its data/.env.
set -Eeuo pipefail
umask 027
[[ $EUID == 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
: "${EXPECTED_COMMIT:?Set EXPECTED_COMMIT to the reviewed full commit SHA}"
[[ $EXPECTED_COMMIT =~ ^[a-f0-9]{40}$ ]] || exit 1
exec 9>/run/lock/kcs-sandbox-install.lock
flock -n 9 || { echo 'Another test installation is running.' >&2; exit 1; }
source_repo=/opt/kcs-app
install_root=/opt/kcs-sandbox
state_root=/var/lib/kcs-sandbox
nginx_file=/etc/nginx/conf.d/kcs-sandbox.conf
unit_file=/etc/systemd/system/kcs-sandbox.service
for command in node npm nginx systemctl python3 git curl runuser ss; do command -v "$command" >/dev/null; done
node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)'
node_path=$(command -v node)
[[ $node_path == /usr/bin/node || $node_path == /usr/local/bin/node ]] || { echo 'Node 24 must be installed in /usr/bin or /usr/local/bin for the isolated service.' >&2; exit 1; }
[[ -d $source_repo/.git ]] || { echo 'Expected existing /opt/kcs-app Git checkout.' >&2; exit 1; }
repo_owner=$(stat -c %U "$source_repo")
resolved=$(runuser -u "$repo_owner" -- git -C "$source_repo" rev-parse "$EXPECTED_COMMIT^{commit}")
[[ $resolved == "$EXPECTED_COMMIT" ]] || exit 1
if ! systemctl is-active --quiet kcs-sandbox; then
 if ss -H -ltn | awk '{print $4}' | grep -Eq ':(8443|8788)$'; then echo 'A test port is already occupied; no configuration changed.' >&2; exit 1; fi
fi
available_kb=$(df -Pk /opt | awk 'NR==2 {print $4}')
[[ $available_kb -ge 2097152 ]] || { echo 'At least 2 GiB free space is required before building the test copy.' >&2; exit 1; }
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
for managed in "$nginx_file" "$unit_file"; do
 if [[ -e $managed ]] && ! head -n1 "$managed" | grep -qx '# KCS isolated sandbox managed v1'; then echo "Refusing unmanaged file: $managed" >&2; exit 1; fi
done
if [[ -e $install_root ]] && [[ ! -f $install_root/.kcs-sandbox-install ]]; then echo 'Refusing unmarked install directory.' >&2; exit 1; fi
if [[ -L $install_root || -L $state_root ]]; then echo 'Sandbox roots must not be symlinks.' >&2; exit 1; fi
if [[ -d $state_root && ! -f $state_root/.sandbox ]] && [[ -n $(ls -A "$state_root") ]]; then echo 'Refusing unmarked data directory.' >&2; exit 1; fi
if ! id kcs-sandbox >/dev/null 2>&1; then useradd --system --user-group --home-dir "$state_root" --shell /usr/sbin/nologin kcs-sandbox; fi
[[ $(id -u kcs-sandbox) != 0 && $(id -nG kcs-sandbox) == kcs-sandbox ]] || { echo "Test user must have only its own unprivileged group." >&2; exit 1; }
install -d -m 755 "$install_root" "$install_root/releases"
touch "$install_root/.kcs-sandbox-install"
install -d -o kcs-sandbox -g kcs-sandbox -m 700 "$state_root"
staging=$(mktemp -d "$install_root/releases/build-XXXXXXXX")
chown "$repo_owner" "$staging"
cleanup(){ rm -rf -- "$staging"; }
trap cleanup EXIT
runuser -u "$repo_owner" -- git -C "$source_repo" archive "$EXPECTED_COMMIT" | tar -x -C "$staging"
chown -R "$repo_owner" "$staging"
runuser -u "$repo_owner" -- bash -c 'cd "$1"; npm ci --no-audit --no-fund; VITE_KCS_SANDBOX=1 npm run build' -- "$staging"
[[ -s $staging/dist/index.html && -f $staging/scripts/sandbox.mjs ]] || exit 1
printf '%s\n' "$EXPECTED_COMMIT" > "$staging/SOURCE_COMMIT"
printf '%s\n' 'kcs-isolated-sandbox-v1' > "$staging/dist/sandbox-build.txt"
chown -R root:root "$staging"
chmod -R a+rX "$staging"
release="$install_root/releases/${EXPECTED_COMMIT}-$(date -u +%Y%m%dT%H%M%SZ)"
mv "$staging" "$release"
# The launcher initializes an empty namespace and random passwords; no production files copied.
runuser -u kcs-sandbox -- env KCS_SANDBOX_ROOT="$state_root" "$node_path" "$release/scripts/sandbox.mjs" --init
backup_dir=$(mktemp -d /var/tmp/kcs-sandbox-config-XXXXXXXX)
chmod 700 "$backup_dir"
[[ ! -e $nginx_file ]] || cp -a "$nginx_file" "$backup_dir/nginx.conf"
[[ ! -e $unit_file ]] || cp -a "$unit_file" "$backup_dir/service"
previous=$(readlink "$install_root/current" || true)
was_active=$(systemctl is-active kcs-sandbox 2>/dev/null || true)
rollback(){
 code=$?; trap - ERR; echo "Test installation failed. Restoring test configuration; production service untouched. Backup: $backup_dir" >&2
 systemctl stop kcs-sandbox 2>/dev/null || true
 if [[ -f $backup_dir/nginx.conf ]]; then cp -a "$backup_dir/nginx.conf" "$nginx_file"; else rm -f "$nginx_file"; fi
 if [[ -f $backup_dir/service ]]; then cp -a "$backup_dir/service" "$unit_file"; else rm -f "$unit_file"; fi
 if [[ -n $previous ]]; then ln -sfn "$previous" "$install_root/current"; else rm -f "$install_root/current"; fi
 systemctl daemon-reload
 if [[ $was_active == active ]]; then systemctl start kcs-sandbox || true; fi
 nginx -t && systemctl reload nginx || true
 exit "$code"
}
trap rollback ERR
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
ln -sfn "$release" "$install_root/current"
nginx -t
systemctl daemon-reload
systemctl restart kcs-sandbox
ready=0
for attempt in $(seq 1 30); do
 if curl --max-time 15 -fsS http://127.0.0.1:8788/api/environment 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["mode"]=="sandbox" and d["origin"]=="https://dispatch.leesaiker.com:8443"' 2>/dev/null; then ready=1; break; fi
 sleep 1
done
[[ $ready == 1 ]]
systemctl reload nginx
curl --max-time 15 -fsS --resolve dispatch.leesaiker.com:8443:127.0.0.1 https://dispatch.leesaiker.com:8443/sandbox-build.txt | grep -qx 'kcs-isolated-sandbox-v1'
curl --max-time 15 -fsS --resolve dispatch.leesaiker.com:8443:127.0.0.1 https://dispatch.leesaiker.com:8443/api/environment | python3 -c 'import json,sys; assert json.load(sys.stdin)["mode"]=="sandbox"'
systemctl enable kcs-sandbox >/dev/null
trap - ERR
printf '\nSANDBOX_VERSION=%s\nSANDBOX_INSTALL=OK\nURL=https://dispatch.leesaiker.com:8443/\n' "$EXPECTED_COMMIT"
echo 'AWS security group must allow TCP 8443 for your test devices. Passwords: sudo cat /var/lib/kcs-sandbox/accounts.txt'
echo 'Production kcs-api and its database were not modified.'
