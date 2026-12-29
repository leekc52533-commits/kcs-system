#!/usr/bin/env python3
"""Prepare a sandbox-only Caddy change; fail closed on unrelated changes."""
import copy
import json
import pathlib
import re
import sys

BEGIN = b"# BEGIN KCS isolated sandbox managed v1\n"
END = b"# END KCS isolated sandbox managed v1\n"


def render(original, block):
    if not block.startswith(BEGIN) or not block.endswith(END):
        raise ValueError("Invalid managed sandbox block")
    if original.count(BEGIN) != original.count(END) or original.count(BEGIN) > 1:
        raise ValueError("Ambiguous sandbox markers; review Caddyfile manually")
    if BEGIN in original:
        start, end = original.index(BEGIN), original.index(END) + len(END)
        if end <= start or (start and original[start - 1:start] != b"\n"):
            raise ValueError("Invalid sandbox marker order or position")
        return original[:start] + block + original[end:]
    # Only append; preserve even a missing final newline in the original prefix.
    return original + b"\n\n" + block


def normalized(config, remove_sandbox=False, config_path=None):
    result = copy.deepcopy(config)
    servers = result.get("apps", {}).get("http", {}).get("servers", {})
    mapped = {}
    for server in servers.values():
        listeners = tuple(sorted(server.get("listen", [])))
        if not listeners or listeners in mapped:
            raise ValueError("Ambiguous Caddy listeners")
        if remove_sandbox and listeners == (":8443",):
            continue
        # Caddy generates group IDs globally and a file_server exclusion for
        # the input Caddyfile. A new site/candidate filename renumbers these
        # without changing routing. Preserve all grouping relationships and
        # every other hidden path when comparing actual behavior.
        groups = {}

        def canonicalize(value):
            if isinstance(value, dict):
                if isinstance(value.get("group"), str):
                    group = value["group"]
                    value["group"] = groups.setdefault(group, len(groups))
                if config_path and value.get("handler") == "file_server" and "hide" in value:
                    value["hide"] = ["<loaded-caddyfile>" if p == str(config_path) else p for p in value["hide"]]
                for child in value.values():
                    canonicalize(child)
            elif isinstance(value, list):
                for child in value:
                    canonicalize(child)

        canonicalize(server)
        mapped[listeners] = server
    if servers:
        result["apps"]["http"]["servers"] = mapped
    return result


def verify(before, after, managed, source_path=None, candidate_path=None):
    old_servers = before.get("apps", {}).get("http", {}).get("servers", {})
    new_servers = after.get("apps", {}).get("http", {}).get("servers", {})
    if not any(":443" in s.get("listen", []) for s in old_servers.values()):
        raise ValueError("Expected existing HTTPS listener on :443")
    old_test = [s for s in old_servers.values() if any(re.search(r":8443$", v) for v in s.get("listen", []))]
    if old_test and not managed:
        raise ValueError("Port 8443 is configured outside the managed sandbox block")
    new_test = [s for s in new_servers.values() if s.get("listen") == [":8443"]]
    if len(new_test) != 1:
        raise ValueError("Expected exactly one sandbox HTTPS listener on :8443")
    if normalized(before, True, source_path) != normalized(after, True, candidate_path):
        raise ValueError("Candidate changes existing Caddy configuration outside :8443; nothing installed")


def main():
    action, *args = sys.argv[1:]
    if action == "render":
        original, block, output = map(pathlib.Path, args)
        output.write_bytes(render(original.read_bytes(), block.read_bytes()))
    elif action == "verify":
        before, after, original, candidate = map(pathlib.Path, args)
        verify(json.loads(before.read_text()), json.loads(after.read_text()), BEGIN in original.read_bytes(), original, candidate)
    elif action == "live":
        expected, actual = (json.loads(pathlib.Path(p).read_text()) for p in args)
        if normalized(expected) != normalized(actual):
            raise ValueError("Running Caddy config differs from its file; reconcile it before installation")
    else:
        raise ValueError("Unknown Caddy preparation action")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError) as error:
        sys.exit(str(error))
