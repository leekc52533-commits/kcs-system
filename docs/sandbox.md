# Independent employee test system

Confirmed by KC on 29-Dec-26. Drivers and attendants may perform real application workflows using disposable test data, without writing production records. KC cannot conveniently change DNS and selected the existing hostname on a separate HTTPS port. This is separate from the existing in-memory employee simulation and read-only employee preview.

## Installation status

Code and local checks are prepared. AWS installation, its firewall/security group, TLS configuration and live browser use have **not** been observed. Production remains the user-reported `652414b262d0b59f8b040bab3c11fec912817501` deployment; publishing this source does not itself deploy production or the test service.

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

Startup rejects production database paths, symlink/hardlink storage, unmarked existing databases, port 8787, non-loopback API bindings, an incorrect test origin and inherited integration credentials. The test web build verifies the backend environment and exact origin before mounting login/application effects. An ordinary production build served on 8443 is also blocked. Nginx CSP confines browser requests to the test origin; TEST banners appear on login and app screens, and new purchase/sales/expense/void numbers have a `TEST-` prefix. External links and telephone links are blocked in the test UI. Current document APIs and permissions remain in use.

This shares the AWS machine, disk and Nginx with production; it is data/process isolation, not a second VM. Do not load-test it. Installation requires at least 2 GiB free disk space. Test business writes stop when free disk space falls below 512 MiB; reset is still available. Downloads remain test documents and should not be used as real financial evidence. Maps, online translation, Jodoo and external route services are intentionally unavailable. Local OCR may work if installed; manual reviewed entry remains available when OCR cannot read a slip.

## Install on AWS

Use the reviewed **full commit SHA** provided with the release, not an unreviewed moving branch. The existing Ubuntu/Debian installation must provide Node >=24 at `/usr/bin/node` or `/usr/local/bin/node`, npm, Git, Python 3, Nginx, systemd, curl, `ss`, `flock`, and an existing certificate for `dispatch.leesaiker.com`.

1. In the existing `/opt/kcs-app` checkout, fetch `origin main`. Fetch does not change the running files. Verify the pinned commit exists.
2. Extract that commit's `scripts/install-sandbox.sh` to a temporary file, then run `sudo env EXPECTED_COMMIT=<full-sha> bash <file>`.
3. The script identifies the existing 443 TLS server and reuses its certificate paths, builds with `VITE_KCS_SANDBOX=1`, provisions the test-only user/state, installs `kcs-sandbox.service` and a separate Nginx server on 8443. It checks Nginx syntax, starts only the test service, and gracefully reloads Nginx. It checks the local HTTPS build marker and API environment before printing `SANDBOX_INSTALL=OK`.
4. If a test service/configuration check fails, it restores the previous **test** service/Nginx configuration and reports the backup directory. It never restores a production database or restarts `kcs-api`. It retains test state for investigation; an old application may not understand newer test schema, so test state may need an explicit reset after a failed upgrade.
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

## Validation

Focused automated checks cover isolated live logins for all three roles; distinct cookies and rejected cross-origin requests; today/tomorrow mobile routes; actual GPS clock-in and arrival; trip start; a payment-proof-only expense and its stored file; physical TN upload, weight confirmation and idempotent attendant registration; owner-only location/reset; reset deleting old files, records and sessions while retaining initial passwords; a separate production sentinel remaining unchanged; rejected linked/unmarked/production storage; blocked external fetch; UI environment mismatch before app effects; and English/Malay/Chinese management controls. Existing crew ticket and expense photo HTTP tests run in ordinary production mode to check unchanged permissions, cookies and numbering.

Validation result: 20 focused tests passed, 0 failed. The normal and test frontend builds, focused lint, shell syntax, TLS-server selection/ambiguity checks and `systemd-analyze verify` passed locally. The existing large-bundle advisory remains. Real AWS systemd isolation, Nginx/TLS, security-group access, mobile camera/GPS permissions and public access must be verified after the user installs; local tests do not claim those deployment checks passed.
