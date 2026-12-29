# Independent employee test system

Confirmed by KC on 29-Dec-26. Drivers and attendants may perform real application workflows using disposable test data, without writing production records. KC cannot conveniently change DNS and selected the existing hostname on a separate HTTPS port. This is separate from the existing in-memory employee simulation and read-only employee preview.

## Installation status

KC's initial AWS terminal evidence on 29-Dec-26 confirmed Node `v24.18.0`, an active **Caddy** service listening on 80/443, no Nginx command, no `kcs-sandbox` service, and no listeners on 8443/8788. The first installer (`780f85b822ab23d39650213a4a3021c152938f41`) stopped at its Nginx prerequisite without a useful error. This was an installer/environment mismatch, not an incorrect user command.

**Subsequent installation reported successful by KC on 29-Dec-26.** The supplied AWS terminal output includes `SANDBOX_VERSION=d7a8bcf2bdbc74a9622795a0eae7cc2326e1f3f5`, `SANDBOX_INSTALL=OK`, `PRODUCTION_HEALTH=OK`, initialization of synthetic accounts, and the enabled `kcs-sandbox.service` symlink. This establishes installer/local HTTPS success from the user-provided result; external firewall access, browser TEST labels/login and employee device use remain unverified.

Config/diagnostic backup: `/var/tmp/kcs-sandbox-config-t8TqTVIu`. Credentials stay in `/var/lib/kcs-sandbox/accounts.txt` and were not shared. The Caddy messages concern input formatting only; validation and installation succeeded, so no formatting rewrite is required for this deployment. Production remains the user-reported `652414b262d0b59f8b040bab3c11fec912817501` application deployment. The test installation output reports that its API/database were not modified.

## Layout and protections

| Item | Production | Test |
| --- | --- | --- |
| URL | `https://dispatch.leesaiker.com/` | `https://dispatch.leesaiker.com:8443/` |
| Service | `kcs-api` | `kcs-sandbox` |
| API | Existing port 8787 | Loopback 127.0.0.1:8788 |
| Code | `/opt/kcs-app` | `/opt/kcs-sandbox/releases/…`, selected by `current` |
| Data | Existing `/var/lib/kcs` | `/var/lib/kcs-sandbox/runs/run-<uuid>/` |
| Session cookie | `kcs_session` | `kcs_test_session` |

The installer archives a pinned Git revision into a new directory; it never merges/resets the production checkout or copies the production database, uploads or `.env`. The test service uses a separate unprivileged OS user, read-only application files, private temporary files and read/write access only to its test state. Systemd hides production paths/home directories, restricts IP traffic to loopback, and limits memory to 768 MiB and CPU to 50% of one CPU. Node external fetch and integration webhooks/sync are disabled. The launcher removes integration credentials. No real employee accounts, customer records or operational vehicle records are copied; only application reference masters and synthetic TEST fixtures are used.

Startup rejects production database paths, symlink/hardlink storage, unmarked existing databases, port 8787, non-loopback API bindings, an incorrect test origin and inherited integration credentials. The test web build verifies the backend environment and exact origin before mounting login/application effects. An ordinary production build served on 8443 is also blocked. The test proxy's CSP confines browser requests to the test origin; TEST banners appear on login and app screens, and new purchase/sales/expense/void numbers have a `TEST-` prefix. External links and telephone links are blocked in the test UI. Current document APIs and permissions remain in use.

This shares the AWS machine, disk and HTTPS proxy with production; it is data/process isolation, not a second VM. The Caddy installer appends one managed 8443 site to `/etc/caddy/Caddyfile` and gracefully reloads Caddy; it does not restart Caddy or `kcs-api`. Existing production configuration outside that block is retained. Do not load-test it. Installation requires at least 2 GiB free disk space. Test business writes stop when free disk space falls below 512 MiB; reset is still available. Downloads remain test documents and should not be used as real financial evidence. Maps, online translation, Jodoo and external route services are intentionally unavailable. Local OCR may work if installed; manual reviewed entry remains available when OCR cannot read a slip.

## Install on AWS

Use the reviewed **full commit SHA** provided with the release, not an unreviewed moving branch. The existing Ubuntu/Debian installation must provide Node >=24 at `/usr/bin/node` or `/usr/local/bin/node`, npm, Git, Python 3, systemd, curl, `ss`, `flock`, and the current active HTTPS server. Caddy takes priority when active; Nginx is only used on an existing Nginx installation. **Do not install Nginx on KC's Caddy server.**

Caddy preflight requires its service start/reload commands to use a regular `/etc/caddy/Caddyfile`, its local admin API at `localhost:2019`/`127.0.0.1:2019`, matching disk/live configuration, and a healthy existing production HTTPS endpoint. Custom API-only or differently configured services stop with a review message before activation. Relative imports retain their directory. The helper compares adapted configurations by listeners and route-group relationships, allowing only the managed 8443 server to change; auto-generated group names and the candidate filename's file-server exclusion are normalized. Other production routes, global options, headers and TLS settings must match.

1. In the existing `/opt/kcs-app` checkout, fetch `origin main`. Fetch does not change the running files. Verify the pinned commit exists.
2. Extract that commit's `scripts/install-sandbox.sh` to a temporary file, then run `sudo env EXPECTED_COMMIT=<full-sha> bash <file>`.
3. The script prints `HTTPS_PROXY=caddy`, validates a candidate under the Caddy service user, builds with `VITE_KCS_SANDBOX=1`, provisions the test-only user/state and installs `kcs-sandbox.service`. Caddy manages the same hostname's TLS; the installer never extracts its private key. After the loopback API is ready, it atomically installs the managed site and gracefully reloads Caddy. Existing Nginx installations retain the separate Nginx config/certificate-path workflow. It checks the local HTTPS build marker, exact sandbox environment, production health and unchanged production API PID before printing `PRODUCTION_HEALTH=OK` and `SANDBOX_INSTALL=OK`.
4. Failure prints `SANDBOX_INSTALL=FAILED stage=… exit=…`. Missing commands and unsupported Node versions have explicit messages. Activation failure restores the prior test service, release symlink and proxy configuration; a new failed service is disabled. The backup path is printed (`/var/tmp/kcs-sandbox-config-…`, root-only). If another operator edited Caddyfile after activation, the installer preserves that edit and requests manual recovery rather than overwriting it. It never restores a production database or restarts `kcs-api`. Test state is retained for investigation; an old application may not understand newer test schema, so test state may need an explicit reset after a failed upgrade.
5. In the EC2 instance's security group, add inbound **Custom TCP, port 8443**, scoped to the tester's public IP/CIDR. Start with the same Wi-Fi network for desktop and phone. Mobile data/another office may require a different allowed IP. If a host firewall or custom network ACL is active, it also needs the corresponding test access. Do not expose API port 8788. Keep existing 443 rules unchanged.
6. Visit `https://dispatch.leesaiker.com:8443/`. Confirm the TEST banner before signing in.

Passwords are randomly generated during installation and stored mode 0600, inside the protected test state directory. View them **only in your AWS terminal**:

```bash
sudo cat /var/lib/kcs-sandbox/accounts.txt
```

Do not paste passwords into chat. Accounts:

- `test-admin`: full administrator for approvals, test location and reset.
- `test-driver`: driver, synthetic RM500 cash float, today's approved trip and tomorrow's draft.
- `test-crew`: attendant assigned to the same TEST truck and trips.

Both trips contain TEST Customer 1 (Credit) and TEST Customer 2 (Cash), with OCC test pricing. No customer payments, employee wages or notifications in production are changed. Test notifications/approvals remain inside this isolated test database.

## First use and reset

1. Sign in as `test-admin`, expand **Test administration / Pengurusan ujian / 测试管理**, and choose the current-position button. Allow location access. This changes only seeded TEST customers, depot and TEST truck dispatch coordinates so arrival and attendance can be tried at the current location.
2. Sign out and sign in as driver or crew. Follow ordinary clock-in, guide, trip, bill, expense and weight screens. Normal photo, eligibility and approval rules still apply. Use another browser/incognito window or phone for the other role if testing together.
3. Use `test-admin` to approve requests in the normal management pages. A test driver cannot grant themselves reset or location permissions.
4. To start over, open Test administration, choose reset, type `RESET TEST`, and confirm. All testers are logged out. All test changes, documents and photos are removed after a new seed succeeds; today's/tomorrow's examples are rebuilt using Asia/Kuching dates. **All three passwords return to the initial values in accounts.txt**, including if they were changed in the test UI. The TEST location also returns to its seed location and should be set again.
5. Reset affects everyone using this test instance. It is never automatic on ordinary restart or login. If returning on another day, reset intentionally for fresh sample trips.

The launcher creates a new UUID run and switches `active.json` only after successful seeding; failed seeding retains the previous active run. A stale reset generation is rejected. `RESET TEST` is not available in production. Routine app restart retains all test data.

For diagnosis (without printing passwords):

```bash
sudo systemctl status kcs-sandbox --no-pager
sudo journalctl -u kcs-sandbox -n 60 --no-pager
curl -fsS http://127.0.0.1:8788/api/environment
```

To stop test access: `sudo systemctl disable --now kcs-sandbox`, and remove only its 8443 security-group rule. Keep test data until deletion is explicitly requested. Updating production later does not automatically update this pinned test release; rerun the installer with a reviewed revision when needed.

### Recovery and maintenance

- Before proxy activation, the root-only diagnostic directory retains `Caddyfile.before`, adapted before/after JSON and live configuration evidence. These may contain private configuration; do not paste them into chat. Test passwords remain in the separate protected `accounts.txt`.
- Before changing a Caddyfile manually, compare the current file with `Caddyfile.installed` in that installation's backup. Restore `Caddyfile.before` only if no unrelated operator changes would be lost; otherwise remove only the two clearly marked sandbox delimiters and the block between them. Preserve any other edits. Validate as the configured Caddy service user, reload Caddy, and check production HTTPS health. Never stop the production proxy just to remove test access.
- A custom service path/admin endpoint, disk/live drift, an unmanaged 8443 configuration, or a production-route difference is a preflight block requiring inspection, not a reason to bypass the guard. Review the named failure stage and service journal. Build failures occur before service/proxy activation.
- No database schema or application permission change is part of this installer correction. Existing test admin, driver and attendant permissions and all production financial/GPS/approval behavior remain unchanged. The same host still shares CPU, memory, disk and Caddy; service-level isolation is not VM isolation.

## Validation

Focused automated checks cover isolated live logins for all three roles; distinct cookies and rejected cross-origin requests; today/tomorrow mobile routes; actual GPS clock-in and arrival; trip start; a payment-proof-only expense and its stored file; physical TN upload, weight confirmation and idempotent attendant registration; owner-only location/reset; reset deleting old files, records and sessions while retaining initial passwords; a separate production sentinel remaining unchanged; rejected linked/unmarked/production storage; blocked external fetch; UI environment mismatch before app effects; and English/Malay/Chinese management controls. Existing crew ticket and expense photo HTTP tests run in ordinary production mode to check unchanged permissions, cookies and numbering.

Original application validation: 20 focused tests passed, 0 failed. The normal and test frontend builds, focused lint, shell syntax, TLS-server selection/ambiguity checks and `systemd-analyze verify` passed locally. The existing large-bundle advisory remains.

Installer correction validation (29-Dec-26): run `CADDY_BIN=/path/to/caddy python3 test/sandboxInstaller.test.py -v`, `bash -n scripts/install-sandbox.sh`, and `node --test --test-concurrency=1 test/sandbox.test.mjs test/sandboxUi.test.mjs`. The installer tests cover real Caddy adaptation and relative imports; actual local HTTPS reload, API path preservation, SPA fallback, security headers and rollback while keeping the production fixture available; successful/repeated installation; early failures; service/reload/HTTPS/production-health failures; and preservation of a concurrent operator edit. Systemd, package builds and AWS installation in the fault-injection suite are simulated in temporary paths without root access. Local HTTPS uses an isolated test CA and temporary processes, not the AWS certificate. Real AWS systemd isolation, certificate reuse, security-group access, mobile camera/GPS permissions and public access still require evidence after installation.

Result: 9 installer/configuration tests passed with Caddy v2.11.9, including unchanged HTTP redirects and disk/live config comparison; 4 existing sandbox API/UI tests passed. Shell syntax and whitespace checks passed. No frontend or business-code change was made in this correction.

Upstream references: [Caddy service operation](https://caddyserver.com/docs/running), [Caddy CLI validation/reload](https://caddyserver.com/docs/command-line), [SPA and proxy patterns](https://caddyserver.com/docs/caddyfile/patterns).
