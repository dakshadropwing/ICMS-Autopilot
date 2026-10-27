#!/usr/bin/env python3
"""Post-deploy verification, run by .github/workflows/deploy.yml on the server after `docker compose up -d`.

  post_deploy_check.py --config monitoring/monitor.json --release <git sha> [--docker "sudo docker"] [--timeout 240]

For every service listed in `deploy.services` (monitoring/monitor.json) it requires, within --timeout seconds:
  * the container is running and Docker reports it healthy ("starting" during normal start-up is waited out, not a failure),
  * backends: /api/health/ready answers {"status": "ready"} (or "degraded") from INSIDE the container: the database is reachable,
  * frontends: the health route answers {"status": "ok"},
  * the container runs THIS release (RELEASE variable equals --release),
  * and, after a settle period, the restart counter has not moved (no crash loop).
A container that reports "unhealthy" is only a failure if it has not recovered by the deadline (health checks can flap while a
service warms up). Any failure exits 1 (the workflow fails) and, when ALERT_WEBHOOK_URL is set, announces the failed deployment;
success is announced as INFO. The messages contain service names, release and reasons, never logs, secrets or customer data.
"""
import argparse
import json
import os
import sys
import time
from typing import Callable, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import monitor_lib as lib  # noqa: E402


class Check:
    def __init__(self, cfg: dict, docker, release: str, *, sleep: Optional[Callable] = None, now: Callable = time.monotonic):
        self.cfg, self.docker, self.release, self.now = cfg, docker, release, now
        self.sleep = sleep or (lambda seconds: time.sleep(seconds))

    def _inside_probe(self, c: dict) -> Optional[dict]:
        """Ask the service from inside its own container (works whatever the host port mapping is)."""
        port = c.get("internal_port")
        if not port:
            return None
        if "ready_path" in c:
            code = ("import json,sys,urllib.request,urllib.error\n"
                    "try:\n r=urllib.request.urlopen('http://127.0.0.1:%d%s',timeout=4);print(r.status, r.read(512).decode())\n"
                    "except urllib.error.HTTPError as e:\n print(e.code, e.read(512).decode())\n"
                    "except Exception as e:\n print(0,'')\n") % (port, c["ready_path"])
            rc, out = self.docker.run("exec", c["container"], "python", "-c", code, timeout=15)
        else:
            rc, out = self.docker.run("exec", c["container"], "wget", "-q", "-O", "-", f"http://127.0.0.1:{port}{c['health_path']}", timeout=15)
            out = ("200 " + out) if rc == 0 else "0 "
        if rc != 0 and not out:
            return {"status": 0, "body": None}
        status, _, body = out.strip().partition(" ")
        try:
            return {"status": int(status), "body": json.loads(body) if body else None}
        except ValueError:
            return {"status": 0, "body": None}

    def verify(self, timeout: int) -> Dict[str, dict]:
        deploy = self.cfg["deploy"]
        by_id = {c["id"]: c for c in self.cfg["containers"]}
        targets = [by_id[i] for i in deploy["services"]]
        deadline = self.now() + timeout
        results: Dict[str, dict] = {c["service"]: {"ok": False, "why": "not checked", "ever_unhealthy": False} for c in targets}
        baseline: Dict[str, int] = {}
        pending = list(targets)
        while pending:
            still = []
            for c in pending:
                r = results[c["service"]]
                s = lib.container_summary(self.docker.inspect(c["container"]))
                baseline.setdefault(c["service"], s.get("restart_count", 0))
                if not s["exists"]:
                    r["why"] = "container does not exist"
                elif not s["running"] or s["restarting"]:
                    r["why"] = "container is restarting" if s["restarting"] else "container is not running"
                elif s["health"] == "unhealthy":
                    r["why"], r["ever_unhealthy"] = "container reports unhealthy", True
                elif s["health"] == "starting":
                    r["why"] = "still starting"
                elif c.get("release_env") and s["release"] != self.release:
                    r["why"] = f"running release {s['release'] or 'unknown'}, expected {self.release}"
                else:
                    probe = self._inside_probe(c)
                    body = (probe or {}).get("body") or {}
                    if probe is None:
                        r.update(ok=True, why="ok")
                    elif probe["status"] == 200 and body.get("status") in ("ready", "degraded", "ok"):
                        r.update(ok=True, why="ok" if body.get("status") != "degraded" else "ok (degraded: optional cache down)")
                    elif probe["status"] == 503:
                        r["why"] = "not ready (database unreachable)"
                    else:
                        r["why"] = f"health endpoint answered {probe['status'] or 'nothing'}"
                if not r["ok"]:
                    still.append(c)
            pending = still
            if not pending or self.now() >= deadline:
                break
            self.sleep(5)
        # settle: a service that passed must not be crash-looping
        if all(r["ok"] for r in results.values()):
            self.sleep(deploy["settle_seconds"])
            for c in targets:
                s = lib.container_summary(self.docker.inspect(c["container"]))
                if s.get("restart_count", 0) > baseline[c["service"]] or not s.get("running"):
                    results[c["service"]].update(ok=False, why="restarted during the settle period (crash loop)")
        return results


def announce(results: Dict[str, dict], cfg: dict, release: str, webhook: Optional[str], poster: Callable = lib.post_json,
             allow_insecure: bool = False) -> Optional[dict]:
    failed = sorted(s for s, r in results.items() if not r["ok"])
    if failed:
        summary = "deployment FAILED health verification: " + "; ".join(f"{s}: {results[s]['why']}" for s in failed)
        note = lib.make_notification(state="firing", check_id="deployment", service="deployment", environment=cfg["environment"],
                                     release=release[:12], severity="SEV2", summary=summary, owner="platform")
    else:
        note = lib.make_notification(state="info", check_id="deployment", service="deployment", environment=cfg["environment"],
                                     release=release[:12], severity="SEV3",
                                     summary=f"deployment verified: {len(results)} services healthy on this release", owner="platform")
    if webhook:
        lib.deliver(note, log_path=None, webhook_url=webhook, allow_insecure=allow_insecure, poster=poster)
    return note


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", required=True)
    ap.add_argument("--release", required=True)
    ap.add_argument("--docker", default="docker")
    ap.add_argument("--timeout", type=int, default=240)
    ap.add_argument("--webhook-env", default="ALERT_WEBHOOK_URL")
    args = ap.parse_args(argv)
    try:
        cfg = lib.load_config(args.config)
    except (lib.ConfigError, OSError, ValueError) as exc:
        print(f"configuration error: {exc}", file=sys.stderr)
        return 2
    results = Check(cfg, lib.Docker(args.docker), args.release).verify(args.timeout)
    for service, r in sorted(results.items()):
        print(f"  {'PASS' if r['ok'] else 'FAIL'}  {service}: {r['why']}")
    note = announce(results, cfg, args.release, os.environ.get(args.webhook_env) or None)
    print(note["text"])
    return 0 if all(r["ok"] for r in results.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
