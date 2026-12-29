"""Installer fault injection in temporary paths; no root or live services used.

Run: CADDY_BIN=/path/to/caddy python3 test/sandboxInstaller.test.py -v
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.client import HTTPConnection

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sandbox_caddy", REPO / "scripts/sandbox-caddy.py")
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
CADDY = os.environ.get("CADDY_BIN") or shutil.which("caddy")
BLOCK = (REPO / "scripts/sandbox.Caddyfile").read_bytes()
PRODUCTION = b'''# Existing production must stay byte-for-byte unchanged.
dispatch.leesaiker.com {
    root * /opt/kcs-app/dist
    handle /api/* {
        reverse_proxy 127.0.0.1:8787
    }
    handle {
        try_files {path} /index.html
        file_server
    }
}
'''


class CaddyConfigTests(unittest.TestCase):
    def test_append_and_repeat_preserve_production_bytes(self):
        for original in (PRODUCTION, PRODUCTION.rstrip(b"\n")):
            result = helper.render(original, BLOCK)
            self.assertTrue(result.startswith(original))
            self.assertEqual(helper.render(result, BLOCK), result)
            self.assertEqual(result.count(helper.BEGIN), 1)

    def test_rejects_ambiguous_or_misordered_markers(self):
        for text in (helper.BEGIN, helper.END, BLOCK + BLOCK,
                     helper.END + helper.BEGIN, b"prefix" + BLOCK):
            with self.assertRaises(ValueError):
                helper.render(text, BLOCK)

    def test_rejects_production_route_change_and_unmanaged_port(self):
        production = {"listen": [":443"], "routes": [{"production": True}]}
        before = {"apps": {"http": {"servers": {"srv0": production}}}}
        after = {"apps": {"http": {"servers": {"srv5": production, "srv0": {"listen": [":8443"]}}}}}
        helper.verify(before, after, False)
        with self.assertRaisesRegex(ValueError, "outside :8443"):
            helper.verify(before, json.loads(json.dumps(after).replace('"production": true', '"production": false')), False)
        with self.assertRaisesRegex(ValueError, "outside the managed"):
            helper.verify(after, after, False)
        helper.verify(after, after, True)
        with self.assertRaisesRegex(ValueError, "outside :8443"):
            helper.verify(before, {**after, "admin": {"disabled": True}}, False)

    @unittest.skipUnless(CADDY, "Set CADDY_BIN for real Caddy adapter validation")
    def test_real_caddy_preserves_routes_and_imports(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "production.caddy").write_bytes(PRODUCTION)
            original = root / "Caddyfile"
            candidate = root / ".candidate"
            original.write_bytes(b"import production.caddy\n")
            candidate.write_bytes(helper.render(original.read_bytes(), BLOCK))
            def adapt(file):
                result = subprocess.run([CADDY, "adapt", "--config", str(file), "--adapter", "caddyfile"], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                return json.loads(result.stdout)
            before, after = adapt(original), adapt(candidate)
            helper.verify(before, after, False, original, candidate)
            sandbox = next(s for s in after["apps"]["http"]["servers"].values() if s["listen"] == [":8443"])
            config = json.dumps(sandbox)
            self.assertIn("127.0.0.1:8788", config)
            self.assertNotIn("127.0.0.1:8787", config)
            self.assertIn("/opt/kcs-sandbox/current/dist", config)
            self.assertIn("Content-Security-Policy", config)
            self.assertIn('"/api/*"', config)

    @unittest.skipUnless(CADDY, "Set CADDY_BIN for real HTTPS reload validation")
    def test_real_https_reload_and_rollback_preserve_production(self):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                data = json.dumps({"path": self.path, "status": "ok"}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *_):
                pass

        backend = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=backend.serve_forever, daemon=True).start()
        self.addCleanup(backend.server_close)
        self.addCleanup(backend.shutdown)
        ports = []
        holders = []
        for _ in range(4):
            sock = socket.socket()
            sock.bind(("127.0.0.1", 0))
            ports.append(sock.getsockname()[1])
            holders.append(sock)
        admin, prod, sandbox, http = ports
        for sock in holders:
            sock.close()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "index.html").write_text("TEST frontend")
            (root / "sandbox-build.txt").write_text("kcs-isolated-sandbox-v1\n")
            config = root / "Caddyfile"
            original = (f"{{\n admin 127.0.0.1:{admin}\n skip_install_trust\n https_port {prod}\n http_port {http}\n}}\n"
                        f"https://localhost:{prod} {{\n tls internal\n reverse_proxy 127.0.0.1:{backend.server_port}\n}}\n").encode()
            block = BLOCK.replace(b"https://dispatch.leesaiker.com:8443 {", f"https://localhost:{sandbox} {{\n tls internal".encode())
            block = block.replace(b"/opt/kcs-sandbox/current/dist", str(root).encode())
            block = block.replace(b"127.0.0.1:8788", f"127.0.0.1:{backend.server_port}".encode())
            config.write_bytes(original)
            env = {**os.environ, "XDG_DATA_HOME": str(root / "data"), "XDG_CONFIG_HOME": str(root / "config")}
            with (root / "caddy.log").open("w") as log:
                process = subprocess.Popen([CADDY, "run", "--config", str(config), "--adapter", "caddyfile"], env=env, stdout=log, stderr=log)
                try:
                    ca = root / "data/caddy/pki/authorities/local/root.crt"
                    deadline = time.monotonic() + 10
                    while not ca.exists() and process.poll() is None and time.monotonic() < deadline:
                        time.sleep(0.05)
                    self.assertTrue(ca.exists(), (root / "caddy.log").read_text())
                    context = ssl.create_default_context(cafile=str(ca))
                    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))

                    def read(port, path):
                        with client.open(f"https://localhost:{port}{path}", timeout=3) as response:
                            return response.read(), response.headers

                    def reload_config(data):
                        config.write_bytes(data)
                        result = subprocess.run([CADDY, "reload", "--config", str(config), "--adapter", "caddyfile", "--address", f"127.0.0.1:{admin}"], env=env, capture_output=True, text=True)
                        self.assertEqual(result.returncode, 0, result.stderr)

                    def redirect():
                        connection = HTTPConnection("localhost", http, timeout=3)
                        try:
                            connection.request("GET", "/", headers={"Host": "localhost"})
                            response = connection.getresponse()
                            return response.status, response.getheader("Location")
                        finally:
                            connection.close()

                    for _ in range(40):
                        try:
                            baseline, _ = read(prod, "/api/health")
                            break
                        except OSError:
                            time.sleep(0.05)
                    else:
                        self.fail((root / "caddy.log").read_text())
                    redirect_before = redirect()
                    adapted = json.loads(subprocess.run([CADDY, "adapt", "--config", str(config), "--adapter", "caddyfile"], capture_output=True, check=True).stdout)
                    with client.open(f"http://127.0.0.1:{admin}/config/", timeout=3) as response:
                        self.assertEqual(helper.normalized(adapted), helper.normalized(json.load(response)))
                    reload_config(helper.render(original, block))
                    self.assertIsNone(process.poll())
                    self.assertEqual(read(prod, "/api/health")[0], baseline)
                    self.assertEqual(redirect(), redirect_before)
                    body, headers = read(sandbox, "/api/environment")
                    self.assertEqual(json.loads(body)["path"], "/api/environment")
                    self.assertEqual(headers["X-KCS-Environment"], "sandbox")
                    self.assertIn("default-src 'self'", headers["Content-Security-Policy"])
                    self.assertEqual(read(sandbox, "/login")[0], b"TEST frontend")
                    self.assertEqual(read(sandbox, "/sandbox-build.txt")[0], b"kcs-isolated-sandbox-v1\n")
                    reload_config(original)
                    self.assertEqual(read(prod, "/api/health")[0], baseline)
                    self.assertIsNone(process.poll())
                finally:
                    process.terminate()
                    process.wait(timeout=10)


MOCK = r'''#!/usr/bin/env python3
import json, os, pathlib, subprocess, sys
root=pathlib.Path(os.environ['FIXTURE']); name=pathlib.Path(sys.argv[0]).name; args=sys.argv[1:]
stage=os.environ.get('FAIL_STAGE',''); real=os.environ['REAL_PATH']
with (root/'calls').open('a') as log: log.write(name+' '+json.dumps(args)+'\n')
def execute(command):
    return subprocess.run(command,env={**os.environ,'PATH':real}).returncode
if name=='runuser':
    sys.exit(subprocess.run(args[args.index('--')+1:]).returncode)
if name=='node':
    sys.exit(1 if stage=='node-version' and '-e' in args else 0)
if name=='id':
    if '-u' in args: print('1001')
    elif '-nG' in args: print('kcs-sandbox')
    sys.exit(0)
if name=='chown': sys.exit(0)
if name=='install':
    clean=[]; i=0
    while i<len(args):
        if args[i] in ('-o','-g'): i+=2
        else: clean.append(args[i]); i+=1
    sys.exit(execute(['install',*clean]))
if name=='ss': sys.exit(0)
if name=='df':
    print('Filesystem 1024-blocks Used Available Capacity Mounted\nfake 9000000 1 8999999 1% /')
    sys.exit(0)
if name=='git':
    if 'rev-parse' in args: print('a'*40)
    elif 'show' in args: sys.stdout.write((pathlib.Path(os.environ['REPO'])/args[-1].split(':',1)[1]).read_text())
    elif 'archive' in args: sys.exit(execute(['tar','-c','-C',str(root/'archive'),'.']))
    sys.exit(0)
if name=='npm':
    if stage=='npm-ci' and 'ci' in args: sys.exit(42)
    if 'run' in args:
        if stage=='build': sys.exit(43)
        pathlib.Path('dist').mkdir(exist_ok=True); pathlib.Path('dist/index.html').write_text('TEST')
    sys.exit(0)
if name=='caddy':
    if args[0]=='validate' and stage=='validate': sys.exit(44)
    p=subprocess.run([os.environ['CADDY_BIN'],*args],capture_output=True)
    sys.stdout.buffer.write(p.stdout); sys.stderr.buffer.write(p.stderr)
    if args[0]=='adapt' and args[args.index('--config')+1]==str(root/'etc/caddy/Caddyfile') and not (root/'live.json').exists():
        (root/'live.json').write_bytes(p.stdout)
    sys.exit(p.returncode)
if name=='systemctl':
    action=args[0]; service=args[-1] if action=='is-active' else (args[1] if len(args)>1 else '')
    if action=='show':
        prop=args[args.index('-p')+1]
        if prop in ('ExecStart','ExecReload'): print('/usr/bin/caddy run --config '+str(root/'etc/caddy/Caddyfile')+' ;')
        elif prop=='User': print('root')
        elif prop=='MainPID': print('5678')
    elif action=='is-active':
        active=(service=='caddy' and stage!='no-proxy') or (service=='kcs-sandbox' and (root/'active').exists())
        if '--quiet' not in args: print('active' if active else 'inactive')
        sys.exit(0 if active else 3)
    elif action=='is-enabled': sys.exit(1)
    elif action in ('start','restart') and service=='kcs-sandbox':
        if stage=='service': sys.exit(45)
        (root/'active').touch()
    elif action=='stop' and service=='kcs-sandbox': (root/'active').unlink(missing_ok=True)
    elif action=='reload' and service=='caddy':
        if stage=='reload' and not (root/'reload-failed').exists():
            (root/'reload-failed').touch(); sys.exit(46)
    sys.exit(0)
if name=='curl':
    url=args[-1]
    if '/config/' in url:
        data=json.loads((root/'live.json').read_text())
        if stage=='live-drift': data['admin']={'disabled':True}
        print(json.dumps(data))
    elif ':8443/' in url and stage in ('https','concurrent-edit'):
        if stage=='concurrent-edit':
            with (root/'etc/caddy/Caddyfile').open('a') as file: file.write('\n# concurrent operator change\n')
        sys.exit(22)
    elif url.endswith('/api/health'):
        if stage=='production-health' and (root/'active').exists(): sys.exit(22)
        print(json.dumps({'status':'ok','service':'kcs-api'}))
    elif url.endswith('/sandbox-build.txt'): print('kcs-isolated-sandbox-v1')
    elif url.endswith('/api/environment'): print(json.dumps({'mode':'sandbox','origin':'https://dispatch.leesaiker.com:8443'}))
    sys.exit(0)
sys.exit('Unexpected mock command: '+name)
'''


@unittest.skipUnless(CADDY, "Set CADDY_BIN for installer fault-injection tests")
class InstallerExecutionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="kcs-installer-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        for directory in ("bin", "opt/kcs-app/.git", "var/tmp", "run/lock", "etc/caddy", "etc/systemd/system", "archive/scripts"):
            (self.root / directory).mkdir(parents=True, exist_ok=True)
        (self.root / "archive/scripts/sandbox.mjs").write_text("// stub only")
        self.config = self.root / "etc/caddy/Caddyfile"
        self.config.write_bytes(PRODUCTION)
        script = (REPO / "scripts/install-sandbox.sh").read_text()
        script = script.replace("[[ $EUID == 0 ]]", "[[ 1 == 1 ]]")
        script = script.replace("[[ $node_path == /usr/bin/node || $node_path == /usr/local/bin/node ]]", "[[ -n $node_path ]]")
        for prefix in ("/opt/", "/var/", "/etc/", "/run/lock/"):
            script = script.replace(prefix, str(self.root) + prefix)
        self.script = self.root / "installer.sh"
        self.script.write_text(script)
        for command in ("runuser", "node", "id", "chown", "install", "ss", "df", "git", "npm", "caddy", "systemctl", "curl"):
            file = self.root / "bin" / command
            file.write_text(MOCK)
            file.chmod(0o755)
        self.env = {**os.environ, "PATH": str(self.root / "bin") + ":" + os.environ['PATH'],
                    "REAL_PATH": os.environ['PATH'], "FIXTURE": str(self.root), "REPO": str(REPO),
                    "EXPECTED_COMMIT": "a" * 40, "CADDY_BIN": CADDY,
                    "XDG_DATA_HOME": str(self.root / 'xdg-data'), "XDG_CONFIG_HOME": str(self.root / 'xdg-config')}

    def run_installer(self, stage=""):
        return subprocess.run(["bash", str(self.script)], env={**self.env, "FAIL_STAGE": stage}, capture_output=True, text=True, timeout=30)

    def test_success_and_repeat_keep_production_and_use_caddy_only(self):
        for _ in range(2):
            result = self.run_installer()
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("SANDBOX_INSTALL=OK", result.stdout)
            self.assertIn("PRODUCTION_HEALTH=OK", result.stdout)
            self.assertTrue(self.config.read_bytes().startswith(PRODUCTION))
            self.assertEqual(self.config.read_bytes().count(helper.BEGIN), 1)
            # Advance the fake running config to match the successful reload.
            live = subprocess.run([CADDY, "adapt", "--config", str(self.config), "--adapter", "caddyfile"], capture_output=True, check=True)
            (self.root / 'live.json').write_bytes(live.stdout)
        calls = (self.root / "calls").read_text()
        self.assertNotIn('"restart", "caddy"', calls)
        self.assertNotIn('"restart", "kcs-api"', calls)
        self.assertNotIn('"stop", "kcs-api"', calls)
        self.assertNotIn('nginx', calls)

    def test_preflight_and_build_failures_are_visible_and_leave_config_unchanged(self):
        for stage in ("node-version", "no-proxy", "validate", "live-drift", "npm-ci", "build"):
            with self.subTest(stage=stage):
                result = self.run_installer(stage)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn("SANDBOX_INSTALL=FAILED", result.stderr)
                expected_stage = "build" if stage in ("npm-ci", "build") else ("prerequisites" if stage in ("node-version", "no-proxy") else "proxy-preflight")
                self.assertIn("stage=" + expected_stage, result.stderr)
                self.assertEqual(self.config.read_bytes(), PRODUCTION)
                self.assertFalse((self.root / 'active').exists())

    def test_activation_failures_restore_original_config_and_remove_new_service(self):
        for stage in ("service", "reload", "https", "production-health"):
            with self.subTest(stage=stage):
                result = self.run_installer(stage)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn("SANDBOX_INSTALL=FAILED", result.stderr)
                expected_stage = "activation" if stage == "service" else ("https-activation" if stage == "reload" else "health-checks")
                self.assertIn("stage=" + expected_stage, result.stderr)
                self.assertEqual(self.config.read_bytes(), PRODUCTION)
                self.assertFalse((self.root / 'active').exists())
                self.assertFalse((self.root / 'etc/systemd/system/kcs-sandbox.service').exists())
                self.assertFalse((self.root / 'opt/kcs-sandbox/current').is_symlink())

    def test_concurrent_edit_is_preserved_and_recovery_is_reported(self):
        result = self.run_installer("concurrent-edit")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Manual recovery required", result.stderr)
        self.assertIn(b"concurrent operator change", self.config.read_bytes())


if __name__ == "__main__":
    unittest.main()
