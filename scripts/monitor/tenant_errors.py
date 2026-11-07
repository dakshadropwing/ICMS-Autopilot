#!/usr/bin/env python3
"""Summarize one tenant's recent failures from a service's structured logs WITHOUT showing any customer data.

  tenant_errors.py --container uniex_backend --tenant 101 [--since 30m] [--docker docker]

Output: counts only: requests by status class, the route TEMPLATES with the most 5xx (ids replaced by {id}, no query strings),
the error fingerprints (hash of error type + code location) and when the first and last failure happened. It never prints
log lines, paths with ids, IP addresses, user agents, messages or any request content. The tenant id must be one the operator
already has from an alert or a support ticket; the tool does not search by name, e-mail or any other personal detail.
To read the code location behind a fingerprint use `docker logs <container> | grep <fingerprint>` on the server (the sanitized
event holds the error type, route template and stack frames only).
"""
import argparse
import json
import os
import re
import sys
from typing import Dict, List

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import monitor_lib as lib  # noqa: E402

_JSON_TAIL = re.compile(r"(\{.*\})\s*$")


def template(path: str) -> str:
    path = (path or "").split("?")[0]
    path = re.sub(r"/[0-9a-fA-F-]{8,}(?=/|$)", "/{id}", path)
    return re.sub(r"/\d+(?=/|$)", "/{id}", path)[:120]


def summarize(lines: List[str], tenant: int) -> dict:
    by_class: Dict[str, int] = {}
    routes: Dict[str, int] = {}
    fingerprints: Dict[str, int] = {}
    first = last = None
    for line in lines:
        m = _JSON_TAIL.search(line)
        if not m:
            continue
        try:
            rec = json.loads(m.group(1))
        except ValueError:
            continue
        if rec.get("tenant_id") != tenant:
            continue
        if rec.get("event") == "error":
            fp = str(rec.get("fingerprint", ""))[:12]
            fingerprints[fp] = fingerprints.get(fp, 0) + 1
            first, last = first or rec.get("ts"), rec.get("ts") or last
            continue
        status = rec.get("status")
        if isinstance(status, int):
            klass = f"{status // 100}xx"
            by_class[klass] = by_class.get(klass, 0) + 1
            if status >= 500:
                key = f"{rec.get('method', '?')} {template(rec.get('path', ''))} -> {status}"
                routes[key] = routes.get(key, 0) + 1
    top = lambda d, n=5: [{"key": k, "count": c} for k, c in sorted(d.items(), key=lambda kv: (-kv[1], kv[0]))[:n]]  # noqa: E731
    return {"tenant_id": tenant, "requests_by_status_class": dict(sorted(by_class.items())), "top_failing_routes": top(routes),
            "error_fingerprints": top(fingerprints), "first_error_event": first, "last_error_event": last}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--container", required=True)
    ap.add_argument("--tenant", type=int, required=True)
    ap.add_argument("--since", default="30m")
    ap.add_argument("--docker", default="docker")
    args = ap.parse_args(argv)
    rc, out = lib.Docker(args.docker).run("logs", "--since", args.since, args.container, timeout=60)
    if rc != 0:
        print("could not read the container logs", file=sys.stderr)
        return 1
    print(json.dumps(summarize(out.splitlines(), args.tenant), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
