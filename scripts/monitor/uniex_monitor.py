#!/usr/bin/env python3
"""UniEx uptime / health / error-rate monitor (run every minute from cron; see docs/operations/MONITORING_AND_ALERTING.md).

  uniex_monitor.py --config monitoring/monitor.json [--state ~/.uniex-monitor/state.json] [--log ~/.uniex-monitor/alerts.log]
  uniex_monitor.py --config ... --check-config        validate the configuration and exit
  uniex_monitor.py --config ... --send-test           send one clearly labelled TEST notification to the webhook

What it checks (all defined in monitoring/monitor.json): each service's liveness and readiness endpoints through the PUBLIC
hostname and the local port (so "public down, local fine" = edge/tunnel/DNS is told apart from "service down"), container
state (running, healthy, crash loops), the 5xx rate in the structured request logs with the tenants most affected (ids and
counts only), disk space and backup freshness.

Alerting: a check fires after `fail_after` consecutive failures (default 3 = about 3 minutes at one run per minute), resolves
after `recover_after` consecutive successes, and reminds while still failing; one blip or a deploy restart never pages. Every
event is appended to the local alert log (mode 600). With ALERT_WEBHOOK_URL set (https only) it is also POSTed as a
Slack/Teams/Discord-compatible JSON message. A silence file (~/.uniex-monitor/silence.json) suppresses delivery, not logging.
Always exits 0 on a normal run so cron stays quiet; exit 2 = bad configuration.
"""
import argparse
import fcntl
import os
import shutil
import sys
import time
from typing import Callable, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import monitor_lib as lib  # noqa: E402


def _parse_iso(value: Optional[str]) -> Optional[float]:
    if not value:
        return None
    try:
        return time.mktime(time.strptime(value[:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
    except ValueError:
        return None


class Monitor:
    def __init__(self, cfg: dict, *, state: dict, docker, probe: Callable = lib.http_probe, now: Callable = time.time,
                 disk_usage: Callable = shutil.disk_usage, read_text: Optional[Callable] = None,
                 webhook_url: Optional[str] = None, log_path: Optional[str] = None, silence_path: Optional[str] = None,
                 poster: Callable = lib.post_json, allow_insecure: bool = False,
                 metrics_probe: Callable = lib.text_probe):
        self.cfg, self.docker, self.probe, self.now = cfg, docker, probe, now
        self.metrics_probe = metrics_probe
        self.disk_usage = disk_usage
        self.read_text = read_text or self._read_text
        self.engine = lib.AlertEngine(state.setdefault("checks", {}))
        self.state = state
        self.webhook, self.log_path, self.silence_path = webhook_url, log_path, silence_path
        self.poster, self.allow_insecure = poster, allow_insecure
        self.environment = cfg["environment"]
        self.releases: Dict[str, str] = {}
        self.sent: List[dict] = []
        d = cfg["defaults"]
        self.timeout, self.fail_after, self.recover_after, self.reminders = d["timeout_seconds"], d["fail_after"], d["recover_after"], d["reminder_minutes"]

    @staticmethod
    def _read_text(path: str) -> Optional[str]:
        try:
            with open(os.path.expanduser(path)) as fh:
                return fh.read().strip()
        except OSError:
            return None

    # -- alert plumbing --------------------------------------------------------
    def _decide(self, check_id: str, ok: Optional[bool], *, service: str, severity: str, owner: str, summary_fail: str,
                summary_ok: str, tenants: Optional[List[dict]] = None, fail_after: Optional[int] = None) -> None:
        now = self.now()
        event = self.engine.update(check_id, ok, severity=severity, fail_after=fail_after or self.fail_after,
                                   recover_after=self.recover_after, reminder_minutes=self.reminders[severity], now=now)
        if not event:
            return
        note = lib.make_notification(
            state=event, check_id=check_id, service=service, environment=self.environment, release=self.releases.get(service),
            severity=severity, summary=summary_ok if event == "resolved" else summary_fail, owner=owner, tenants=tenants,
            downtime_minutes=self.engine.downtime_minutes(check_id, now))
        silenced = lib.silence_active(self.silence_path, check_id, now)
        result = lib.deliver(note, log_path=self.log_path, webhook_url=self.webhook, allow_insecure=self.allow_insecure,
                             poster=self.poster, suppressed=silenced)
        self.sent.append(dict(note, **result, suppressed=silenced))

    # -- checks ----------------------------------------------------------------
    def check_containers(self) -> None:
        crash = self.cfg.get("crash_loop", {})
        history = self.state.setdefault("restarts", {})
        for c in self.cfg["containers"]:
            summary = lib.container_summary(self.docker.inspect(c["container"]))
            if summary.get("release"):
                self.releases[c["service"]] = summary["release"]
            ok: Optional[bool]
            if not summary["exists"]:
                ok, why = False, "container does not exist"
            elif not summary["running"] or summary["restarting"]:
                ok, why = False, "container is restarting" if summary["restarting"] else "container is not running"
            elif summary["health"] == "unhealthy":
                ok, why = False, "container health check failing"
            elif summary["health"] == "starting":
                started = _parse_iso(summary["started_at"])
                ok, why = (False, "still starting after 5 minutes") if started and self.now() - started > 300 else (None, "starting")
            else:
                ok, why = True, "ok"
            self._decide(c["id"], ok, service=c["service"], severity=c["severity"], owner=c["owner"],
                         summary_fail=why, summary_ok="container healthy again")
            if crash and summary["exists"]:
                key, now = c["container"], self.now()
                points = [p for p in history.get(key, []) if now - p[0] <= crash["window_minutes"] * 60]
                points.append([now, summary["restart_count"]])
                history[key] = points
                restarts = points[-1][1] - points[0][1]
                self._decide(f"crash-loop-{c['id']}", restarts < crash["restarts_in_window"], service=c["service"],
                             severity=crash["severity"], owner=c["owner"], fail_after=1,
                             summary_fail=f"{restarts} restarts in {crash['window_minutes']} minutes (crash loop)",
                             summary_ok="no longer restarting")

    def check_http(self) -> None:
        for t in self.cfg["http_targets"]:
            results = {}
            for where in ("public", "local"):
                url = t.get(f"{where}_url")
                if url:
                    status, body, error = self.probe(url, self.timeout)
                    results[where] = lib.evaluate_http(t, status, body, error)
            primary = results.get("public") or results.get("local")
            ok, reason = primary
            if ok is False and "public" in results and results.get("local", (None,))[0] is True:
                reason += "; local endpoint healthy: edge, tunnel or DNS problem"
            elif ok is False and "public" in results and results.get("local", (None,))[0] is False:
                reason += "; local endpoint failing too: service problem"
            what = "readiness" if t["check"] == "readiness" else "uptime"
            self._decide(t["id"], ok, service=t["service"], severity=t["severity"], owner=t["owner"],
                         summary_fail=f"{what} check failing ({reason})", summary_ok=f"{what} check passing again")

    def check_error_rate(self) -> None:
        cfg = self.cfg["error_rate"]
        for rule in cfg["rules"]:
            rc, out = self.docker.run("logs", "--since", f"{cfg['window_minutes']}m", rule["container"], timeout=30)
            if rc != 0:
                continue  # cannot read the logs: say nothing rather than guess
            counts = lib.parse_request_log(out.splitlines())
            pct = (counts["errors"] * 100.0 / counts["total"]) if counts["total"] else 0.0
            bad = counts["errors"] >= rule["min_errors"] and pct >= rule["min_percent"]
            tenants = lib.top_tenants(counts["tenants"], cfg.get("tenant_top_n", 3)) if bad else None
            self._decide(rule["id"], not bad, service=rule["service"], severity=rule["severity"], owner=rule["owner"],
                         summary_fail=f"elevated server error rate: {counts['errors']} of {counts['total']} requests failed with 5xx "
                                      f"({pct:.0f}%) in the last {cfg['window_minutes']} minutes",
                         summary_ok="server error rate back to normal", tenants=tenants, fail_after=1)

    def check_host(self) -> None:
        host = self.cfg["host"]
        disk = host.get("disk")
        if disk:
            usage = self.disk_usage(disk["path"])
            pct = usage.used * 100.0 / usage.total
            critical = pct >= disk.get("critical_percent", 101)
            self._decide(disk["id"], pct < disk["warn_percent"], service="host", owner=disk["owner"],
                         severity=disk.get("critical_severity", disk["severity"]) if critical else disk["severity"],
                         summary_fail=f"disk {disk['path']} is {pct:.0f}% full", summary_ok="disk usage back below the threshold",
                         fail_after=1)
        backup = host.get("backup")
        if backup:
            text = self.read_text(backup["status_file"])
            ok, why = True, ""
            if text is None:
                ok, why = False, "no backup status file: no backup has run"
            elif text.startswith("FAILED"):
                ok, why = False, "the last backup FAILED"
            else:
                when = _parse_iso(text.split(" ", 1)[1] if " " in text else None)
                if when is None or self.now() - when > backup["max_age_hours"] * 3600:
                    ok, why = False, f"the last successful backup is older than {backup['max_age_hours']} hours"
            self._decide(backup["id"], ok, service="backups", severity=backup["severity"], owner=backup["owner"],
                         summary_fail=why, summary_ok="backups are current again", fail_after=1)

    def check_metrics_alerts(self) -> None:
        mcfg = self.cfg.get("metrics_alerts")
        if not mcfg:
            return
        url = mcfg.get("local_url")
        if not url:
            return
        status, body, error = self.metrics_probe(url, self.timeout)
        if error or status != 200 or not body:
            return  # avoid false alerts in container setups where /api/metrics is not reachable directly
        parsed = lib.parse_prometheus_metrics(body)
        if "icms_celery_scheduler_up" in parsed:
            max_age = float(mcfg.get("scheduler_max_age_seconds", 180))
            age = parsed.get("icms_celery_scheduler_heartbeat_age_seconds", 999999.0)
            sched_ok = (parsed.get("icms_celery_scheduler_up", 0.0) >= 1.0) and (age <= max_age)
            self._decide(
                "celery-scheduler-stopped",
                sched_ok,
                service="celery-beat",
                severity="SEV1",
                owner="platform",
                summary_fail=f"Celery Beat scheduler stopped or stale (heartbeat age {age:.0f}s > {max_age:.0f}s)",
                summary_ok="Celery Beat scheduler heartbeat resumed",
                fail_after=1,
            )
        if "icms_ai_budget_utilization_percent" in parsed:
            util = parsed.get("icms_ai_budget_utilization_percent", 0.0)
            cb_open = parsed.get("icms_ai_circuit_breaker_open", 0.0) >= 1.0
            warn_pct = float(mcfg.get("llm_spend_warn_pct", 80))
            crit_pct = float(mcfg.get("llm_spend_crit_pct", 100))
            spend_ok = (util < warn_pct) and not cb_open
            sev = "SEV1" if (util >= crit_pct or cb_open) else "SEV2"
            self._decide(
                "llm-spend-threshold",
                spend_ok,
                service="backend",
                severity=sev,
                owner="platform",
                summary_fail=f"LLM daily spend alert: {util:.1f}% of budget used (circuit_open={cb_open})",
                summary_ok="LLM daily spend back below warning threshold",
                fail_after=1,
            )
        if "icms_celery_queue_depth_total" in parsed:
            depth = parsed.get("icms_celery_queue_depth_total", 0.0)
            warn_d = float(mcfg.get("queue_depth_warn", 100))
            crit_d = float(mcfg.get("queue_depth_crit", 500))
            depth_ok = depth <= warn_d
            sev = "SEV1" if depth > crit_d else "SEV2"
            self._decide(
                "queue-depth-high",
                depth_ok,
                service="celery-worker",
                severity=sev,
                owner="platform",
                summary_fail=f"Celery queue depth high: {int(depth)} queued tasks (threshold {int(warn_d)})",
                summary_ok="Celery queue depth returned to normal",
                fail_after=1,
            )

    def run(self) -> dict:
        self.check_containers()   # first: it learns each service's release for the notifications below
        self.check_http()
        self.check_error_rate()
        self.check_host()
        self.check_metrics_alerts()
        failing = sorted(k for k, v in self.engine.state.items() if v.get("firing"))
        return {"firing": failing, "notifications": self.sent}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", required=True)
    ap.add_argument("--state", default="~/.uniex-monitor/state.json")
    ap.add_argument("--log", default="~/.uniex-monitor/alerts.log")
    ap.add_argument("--silence", default="~/.uniex-monitor/silence.json")
    ap.add_argument("--docker", default="docker")
    ap.add_argument("--webhook-env", default="ALERT_WEBHOOK_URL")
    ap.add_argument("--allow-insecure-webhook", action="store_true", help="tests only: allow http:// webhooks")
    ap.add_argument("--quiet", action="store_true", help="print only when something is firing or was announced (for cron)")
    ap.add_argument("--check-config", action="store_true")
    ap.add_argument("--send-test", action="store_true")
    args = ap.parse_args(argv)
    try:
        cfg = lib.load_config(args.config)
    except (lib.ConfigError, OSError, ValueError) as exc:
        print(f"configuration error: {exc}", file=sys.stderr)
        return 2
    if args.check_config:
        print("configuration ok")
        return 0
    webhook = os.environ.get(args.webhook_env) or None
    if args.send_test:
        note = lib.make_notification(state="test", check_id="monitor-test", service="monitor", environment=cfg["environment"],
                                     release=None, severity="SEV3", summary="this is a TEST notification from uniex_monitor.py; no action needed",
                                     owner="platform")
        result = lib.deliver(note, log_path=args.log, webhook_url=webhook, allow_insecure=args.allow_insecure_webhook)
        print("test notification: logged=%s delivered=%s" % (result["logged"], result["delivered"] if webhook else "no webhook configured"))
        return 0 if (not webhook or result["delivered"]) else 1
    lock_path = os.path.expanduser(args.state) + ".lock"
    os.makedirs(os.path.dirname(lock_path), mode=0o700, exist_ok=True)
    with open(lock_path, "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("another run is in progress; skipping")
            return 0
        state = lib.load_state(args.state)
        monitor = Monitor(cfg, state=state, docker=lib.Docker(args.docker), webhook_url=webhook, log_path=args.log,
                          silence_path=args.silence, allow_insecure=args.allow_insecure_webhook)
        outcome = monitor.run()
        lib.save_state(args.state, state)
    stamp = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    heartbeat = os.path.join(os.path.dirname(os.path.expanduser(args.state)), "last_run")
    with open(heartbeat, "w") as fh:  # lets another tool notice that this monitor itself stopped running
        fh.write(stamp + "\n")
    if outcome["firing"] or outcome["notifications"] or not args.quiet:
        print(f"{stamp} checks={len(state['checks'])} firing={len(outcome['firing'])}"
              + (" [" + ",".join(outcome["firing"]) + "]" if outcome["firing"] else "")
              + f" notifications={len(outcome['notifications'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
