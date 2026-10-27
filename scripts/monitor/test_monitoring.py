"""Tests for the monitor, alert rules, post-deploy verification and the monitoring configuration.

Run: python -m unittest scripts/monitor/test_monitoring.py   (standard library only; no network, no Docker, no real data)
"""
import json
import os
import sys
import tempfile
import unittest

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import monitor_lib as lib  # noqa: E402
import post_deploy_check as pdc  # noqa: E402
import tenant_errors as te  # noqa: E402
import uniex_monitor as um  # noqa: E402

CONFIG = lib.load_config(os.path.join(ROOT, "monitoring", "monitor.json"))
SECRET_MARKERS = ["hunter2", "s3cr3tT0ken", "someone@example.com", "Bearer abc"]


def inspect_doc(*, running=True, restarting=False, health="healthy", restarts=0, release="abc1234", started="2026-10-28T10:00:00Z"):
    state = {"Running": running, "Restarting": restarting, "StartedAt": started}
    if health:
        state["Health"] = {"Status": health}
    return {"State": state, "RestartCount": restarts,
            "Config": {"Env": ["PATH=/usr/bin", "JWT_SECRET=hunter2", f"RELEASE={release}", "DATABASE_URL=postgresql://u:hunter2@db/x"]}}


class FakeDocker:
    def __init__(self, docs=None, logs=None):
        self.docs, self.logs, self.calls = docs or {}, logs or {}, []

    def inspect(self, name):
        doc = self.docs.get(name)
        if isinstance(doc, list):
            doc = doc.pop(0) if len(doc) > 1 else doc[0]
        return doc

    def run(self, *args, timeout=20):
        self.calls.append(args)
        if args[0] == "logs":
            return 0, self.logs.get(args[-1], "")
        if args[0] == "exec":
            out = self.probe_output(args[1])
            if args[2] == "wget":                       # busybox wget prints only the body
                return 0, out.split(" ", 1)[1] if out.startswith("200 ") else ""
            return 0, out
        return 1, ""

    probe_output = staticmethod(lambda container: '200 {"status": "ready"}' if "backend" in container else '200 {"status": "ok"}')


def healthy_docker(**overrides):
    docs = {c["container"]: inspect_doc() for c in CONFIG["containers"]}
    docs.update(overrides)
    return FakeDocker(docs)


def probe_all_ok(url, timeout):
    if url.endswith("/ready"):
        return 200, {"status": "ready"}, None
    return 200, {"status": "ok"}, None


class ConfigTests(unittest.TestCase):
    def test_shipped_configuration_is_valid(self):
        lib.validate_config(CONFIG)

    def test_broken_configurations_are_rejected(self):
        for mutate, text in [
            (lambda c: c["http_targets"][0].update(severity="SEV9"), "severity"),
            (lambda c: c["http_targets"][0].update(public_url="http://insecure.example/health"), "https"),
            (lambda c: c["http_targets"][0].pop("expect_json"), "expect_json"),
            (lambda c: c["deploy"]["services"].append("container-nope"), "unknown id"),
            (lambda c: c["defaults"].update(fail_after=0), "fail_after"),
            (lambda c: c["error_rate"]["rules"][0].update(min_percent=0), "min_percent"),
            (lambda c: c.pop("host"), "missing section"),
        ]:
            cfg = json.loads(json.dumps(CONFIG))
            mutate(cfg)
            with self.assertRaises(lib.ConfigError, msg=text) as cm:
                lib.validate_config(cfg)
            self.assertIn(text, str(cm.exception))

    def test_every_production_service_has_uptime_container_and_owner_coverage(self):
        containers = {c["service"] for c in CONFIG["containers"]}
        self.assertTrue({"backend", "superadmin-backend", "portal", "admin", "super-admin", "postgres", "postgres-superadmin", "redis"} <= containers)
        liveness = {t["service"] for t in CONFIG["http_targets"] if t["check"] == "liveness"}
        self.assertEqual(liveness, {"backend", "superadmin-backend", "portal", "admin", "super-admin"})
        readiness = {t["service"] for t in CONFIG["http_targets"] if t["check"] == "readiness"}
        self.assertEqual(readiness, {"backend", "superadmin-backend"})
        rules = {r["service"] for r in CONFIG["error_rate"]["rules"]}
        self.assertEqual(rules, {"backend", "superadmin-backend"})
        for t in CONFIG["http_targets"]:
            self.assertTrue(t["public_url"].startswith("https://") and t["local_url"].startswith("http://127.0.0.1"))
        self.assertEqual({c["severity"] for c in CONFIG["containers"] if c["service"] in ("backend", "postgres")}, {"SEV1"})

    def test_compose_files_declare_healthchecks_and_release(self):
        for name in ("docker-compose.pi.yml", "docker-compose.yml"):
            compose = yaml.safe_load(open(os.path.join(ROOT, name)))
            services = compose["services"]
            for svc in ("postgres", "postgres-superadmin", "redis", "backend", "superadmin-backend", "portal", "admin", "super-admin"):
                self.assertIn("healthcheck", services[svc], f"{name}: {svc} has no healthcheck")
            for svc in ("backend", "superadmin-backend"):
                self.assertIn("RELEASE", services[svc]["environment"], f"{name}: {svc} does not receive RELEASE")
            for svc in ("portal", "admin", "super-admin"):
                self.assertIn("NEXT_PUBLIC_RELEASE", services[svc]["build"]["args"])
                self.assertIn("/api/health", json.dumps(services[svc]["healthcheck"]["test"]))

    def test_dockerfiles_pass_the_release_to_the_browser_bundle(self):
        for app in ("unified-portal", "admin", "super-admin"):
            text = open(os.path.join(ROOT, "apps", app, "Dockerfile")).read()
            self.assertIn("ARG NEXT_PUBLIC_RELEASE", text)
            self.assertIn("ENV NEXT_PUBLIC_RELEASE=$NEXT_PUBLIC_RELEASE", text)

    def test_deploy_workflow_verifies_and_announces(self):
        text = open(os.path.join(ROOT, ".github", "workflows", "deploy.yml")).read()
        wf = yaml.safe_load(text)
        steps = wf["jobs"]["deploy"]["steps"]
        names = [s.get("name") for s in steps]
        self.assertIn('echo "RELEASE=${{ github.sha }}"', text)
        self.assertIn("scripts/monitor/post_deploy_check.py", text)
        verify = next(s for s in steps if s.get("name") == "Build, Restart, and Verify Production Containers")
        self.assertIn("post_deploy_check.py", verify["with"]["script"])
        self.assertIn("--release", verify["with"]["script"])
        self.assertEqual(verify["with"]["envs"], "ALERT_WEBHOOK_URL")
        # the post-deploy check runs after containers start and before "Deploy complete"
        script = verify["with"]["script"]
        self.assertLess(script.index("up -d"), script.index("post_deploy_check.py"))
        self.assertLess(script.index("post_deploy_check.py"), script.index("Deploy complete"))
        failure = steps[-1]
        self.assertEqual((failure["name"], failure["if"]), ("Announce failed deployment", "failure()"))
        self.assertNotIn("secrets.", failure["run"])           # the webhook arrives through env, never inlined
        self.assertIn("Announce failed deployment", names)

    def test_no_secret_values_in_monitoring_files(self):
        for rel in ("monitoring/monitor.json",):
            text = open(os.path.join(ROOT, rel)).read()
            self.assertNotIn("hooks.slack.com", text)
            self.assertNotRegex(text, r"https://[^\"]*(?:token|secret|key)=")


class AlertEngineTests(unittest.TestCase):
    def engine(self):
        return lib.AlertEngine({})

    def step(self, e, ok, now, **kw):
        args = dict(severity="SEV1", fail_after=3, recover_after=2, reminder_minutes=60, now=now)
        args.update(kw)
        return e.update("c", ok, **args)

    def test_fires_only_after_consecutive_failures_and_resolves_after_consecutive_successes(self):
        e = self.engine()
        events = [self.step(e, False, t * 60) for t in range(3)]
        self.assertEqual(events, [None, None, "firing"])
        self.assertIsNone(self.step(e, True, 200))
        self.assertEqual(self.step(e, True, 260), "resolved")
        self.assertEqual(e.downtime_minutes("c", 260), 2)

    def test_blips_and_flapping_never_fire(self):
        e = self.engine()
        for t, ok in enumerate([False, False, True, False, False, True, False, False, True]):
            self.assertIsNone(self.step(e, ok, t * 60))

    def test_reminder_while_firing_and_not_before(self):
        e = self.engine()
        for t in range(3):
            self.step(e, False, t * 60)
        self.assertIsNone(self.step(e, False, 10 * 60))
        self.assertEqual(self.step(e, False, 2 * 60 + 3600), "reminder")
        self.assertIsNone(self.step(e, False, 2 * 60 + 3600 + 60))

    def test_not_applicable_changes_nothing(self):
        e = self.engine()
        self.step(e, False, 0)
        self.step(e, None, 60)
        self.step(e, False, 120)
        self.assertEqual(self.step(e, False, 180), "firing")           # the None did not reset the streak... (3rd real failure)


class HttpEvaluationTests(unittest.TestCase):
    liveness = {"expect_json": {"status": "ok"}}
    readiness = {"expect_json_any": [{"status": "ready"}, {"status": "degraded"}], "skip_if_status": [404]}

    def test_cases(self):
        ev = lib.evaluate_http
        self.assertEqual(ev(self.liveness, 200, {"status": "ok"}, None), (True, "ok"))
        self.assertEqual(ev(self.liveness, 200, {"status": "nope"}, None)[0], False)
        self.assertEqual(ev(self.liveness, 502, None, None), (False, "http 502"))
        self.assertEqual(ev(self.liveness, None, None, "timeout"), (False, "timeout"))
        self.assertEqual(ev(self.readiness, 200, {"status": "degraded"}, None)[0], True)
        self.assertEqual(ev(self.readiness, 503, {"status": "not_ready"}, None), (False, "http 503"))
        self.assertIsNone(ev(self.readiness, 404, None, None)[0])         # not deployed yet: neither failure nor recovery
        self.assertEqual(ev(self.liveness, 200, None, "invalid-json")[0], False)
        self.assertIsNone(ev(self.readiness, 404, None, "invalid-json")[0])   # an HTML 404 page = route not deployed yet
        self.assertEqual(ev(self.liveness, 502, None, "invalid-json")[0], False)

    def test_probe_classifies_errors_without_leaking_urls(self):
        import socket
        import urllib.error

        def refuses(req, t):
            raise urllib.error.URLError(ConnectionRefusedError("x"))

        def slow(req, t):
            raise socket.timeout("slow")
        self.assertEqual(lib.http_probe("https://x.example/health", opener=refuses), (None, None, "connection"))
        self.assertEqual(lib.http_probe("https://x.example/health", opener=slow), (None, None, "timeout"))


class RequestLogTests(unittest.TestCase):
    def line(self, **kw):
        rec = {"request_id": "r", "method": "GET", "path": "/api/x", "status": 200, "tenant_id": None}
        rec.update(kw)
        return "2026-10-28 10:00:00  INFO      icms.audit  " + json.dumps(rec)

    def test_counts_errors_and_tenants_only(self):
        lines = [self.line() for _ in range(7)] + [self.line(status=500, tenant_id=5)] * 3 + [self.line(status=503, tenant_id=9),
                 self.line(status=404, tenant_id=5), "garbage line", "2026 INFO uvicorn started",
                 "x icms {\"event\": \"error\", \"level\": \"error\", \"fingerprint\": \"abc123abc123\", \"message\": \"someone@example.com\"}"]
        c = lib.parse_request_log(lines)
        self.assertEqual((c["total"], c["errors"], c["error_events"]), (12, 4, 1))
        self.assertEqual(lib.top_tenants(c["tenants"], 3), [{"tenant_id": 5, "errors": 3}, {"tenant_id": 9, "errors": 1}])
        self.assertEqual(set(lib.top_tenants(c["tenants"], 3)[0]), {"tenant_id", "errors"})    # ids and counts, nothing else


class TenantErrorsTests(unittest.TestCase):
    def test_summary_shows_counts_for_one_tenant_and_no_customer_data(self):
        def req(tenant, status, path="/api/shipments/123/events", ip="203.0.113.5"):
            return "2026 INFO icms.audit " + json.dumps({"request_id": "r", "method": "GET", "path": path, "status": status,
                                                         "tenant_id": tenant, "client_ip": ip, "user_agent": "Mozilla secret-ua",
                                                         "query": "email=someone@example.com"})
        lines = [req(101, 200)] * 4 + [req(101, 500)] * 3 + [req(101, 502, "/api/shipments/9/book")] + [req(202, 500)] * 5 + [
            "x icms " + json.dumps({"event": "error", "tenant_id": 101, "fingerprint": "abc123abc123def", "ts": "2026-10-28T10:00:00Z",
                                    "message": "someone@example.com failed", "route": "/api/x"}), "garbage"]
        summary = te.summarize(lines, 101)
        self.assertEqual(summary["requests_by_status_class"], {"2xx": 4, "5xx": 4})
        self.assertEqual(summary["top_failing_routes"][0], {"key": "GET /api/shipments/{id}/events -> 500", "count": 3})
        self.assertEqual(summary["error_fingerprints"], [{"key": "abc123abc123", "count": 1}])
        dump = json.dumps(summary)
        for leaked in ("203.0.113.5", "secret-ua", "someone@example.com", "shipments/123", "/api/shipments/9"):
            self.assertNotIn(leaked, dump)
        self.assertEqual(te.summarize(lines, 999)["requests_by_status_class"], {})


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))
        self.log = os.path.join(self.tmp, "alerts.log")
        self.silence = os.path.join(self.tmp, "silence.json")
        self.clock = [1_000_000.0]
        self.posted = []

    def monitor(self, docker, probe=probe_all_ok, state=None, webhook="https://hooks.example.test/secret-path-token", **kw):
        return um.Monitor(CONFIG, state=state if state is not None else {}, docker=docker, probe=probe, now=lambda: self.clock[0],
                          disk_usage=kw.pop("disk_usage", lambda p: type("U", (), {"used": 40, "total": 100})()),
                          read_text=kw.pop("read_text", lambda p: "ok 2026-10-28T09:00:00Z"),
                          webhook_url=webhook, log_path=self.log, silence_path=self.silence,
                          poster=lambda url, payload: self.posted.append((url, payload)) or True, **kw)

    def tick(self, mon, minutes=1):
        out = mon.run()
        self.clock[0] += minutes * 60
        return out

    def run_cycles(self, state, docker, probe, n):
        results = []
        for _ in range(n):
            mon = self.monitor(docker, probe, state)
            results.append(self.tick(mon))
        return results

    def test_healthy_system_is_quiet(self):
        results = self.run_cycles({}, healthy_docker(), probe_all_ok, 5)
        self.assertTrue(all(not r["firing"] and not r["notifications"] for r in results))
        self.assertEqual(self.posted, [])

    def test_outage_alerts_after_three_checks_with_context_then_recovers(self):
        state = {}
        down = lambda url, t: (None, None, "timeout") if "mainapi" in url or "8000" in url else probe_all_ok(url, t)  # noqa: E731
        results = self.run_cycles(state, healthy_docker(), down, 3)
        self.assertEqual([len(r["notifications"]) for r in results], [0, 0, 2])        # liveness + readiness
        live = next(n for n in results[2]["notifications"] if n["check"] == "backend-liveness")
        self.assertEqual((live["state"], live["severity"], live["service"], live["environment"], live["release"], live["owner"]),
                         ("firing", "SEV1", "backend", "production", "abc1234", "platform"))
        self.assertIn("service problem", live["text"])                                   # public AND local failing
        for n in results[2]["notifications"]:
            self.assertTrue(all(m not in n["text"] for m in SECRET_MARKERS))
        self.assertEqual(len(self.posted), 2)
        recovered = self.run_cycles(state, healthy_docker(), probe_all_ok, 2)
        self.assertEqual(sorted(n["state"] for r in recovered for n in r["notifications"]), ["resolved", "resolved"])
        self.assertIn("Down for about", recovered[1]["notifications"][0]["text"])
        lines = [json.loads(line) for line in open(self.log)]
        self.assertEqual([entry["state"] for entry in lines], ["firing", "firing", "resolved", "resolved"])
        self.assertEqual(oct(os.stat(self.log).st_mode & 0o777), "0o600")

    def test_public_down_but_local_healthy_is_diagnosed_as_edge_problem(self):
        probe = lambda url, t: (None, None, "connection") if url.startswith("https://customer") else probe_all_ok(url, t)  # noqa: E731
        results = self.run_cycles({}, healthy_docker(), probe, 3)
        note = results[2]["notifications"][0]
        self.assertEqual((note["check"], note["severity"], note["service"]), ("portal-liveness", "SEV2", "portal"))
        self.assertIn("edge, tunnel or DNS", note["text"])

    def test_readiness_failure_is_sev2_not_an_outage(self):
        probe = lambda url, t: (503, {"status": "not_ready"}, None) if url.endswith("/ready") and "mainapi" in url else probe_all_ok(url, t)  # noqa: E731
        results = self.run_cycles({}, healthy_docker(), probe, 3)
        note = results[2]["notifications"][0]
        self.assertEqual((note["check"], note["severity"]), ("backend-readiness", "SEV2"))

    def test_endpoint_not_deployed_yet_is_not_an_alert(self):
        probe = lambda url, t: (404, None, None) if url.endswith("/ready") else probe_all_ok(url, t)  # noqa: E731
        results = self.run_cycles({}, healthy_docker(), probe, 6)
        self.assertTrue(all(not r["firing"] for r in results))

    def test_container_states_starting_is_transient_unhealthy_is_not(self):
        starting = healthy_docker(uniex_portal=inspect_doc(health="starting", started="2026-10-28T10:00:00Z"))
        self.clock[0] = 1_793_181_700.0   # a few seconds after StartedAt
        import time as _t
        started = _t.mktime(_t.strptime("2026-10-28T10:00:00", "%Y-%m-%dT%H:%M:%S")) - _t.timezone
        self.clock[0] = started + 30
        self.assertTrue(all(not r["firing"] for r in self.run_cycles({}, starting, probe_all_ok, 5)))
        unhealthy = healthy_docker(uniex_admin=inspect_doc(health="unhealthy"))
        results = self.run_cycles({}, unhealthy, probe_all_ok, 3)
        self.assertEqual([n["check"] for n in results[2]["notifications"]], ["container-admin"])
        gone = healthy_docker(uniex_redis=None)
        note = self.run_cycles({}, gone, probe_all_ok, 3)[2]["notifications"][0]
        self.assertEqual((note["check"], note["severity"]), ("container-redis", "SEV3"))

    def test_crash_loop_alerts_immediately(self):
        state = {}
        results = []
        for restarts in (0, 1, 2, 3, 4):
            docker = healthy_docker(uniex_backend=inspect_doc(restarts=restarts))
            results.append(self.tick(self.monitor(docker, probe_all_ok, state)))
        fired = [n for r in results for n in r["notifications"] if n["check"] == "crash-loop-container-backend"]
        self.assertEqual(len(fired), 1)
        self.assertEqual(fired[0]["severity"], "SEV2")

    def test_error_rate_alert_names_tenants_by_id_only(self):
        ok_line = '2026 INFO icms.audit {"request_id": "r", "status": 200, "tenant_id": 5}'
        bad = ['2026 INFO icms.audit {"request_id": "r", "status": 500, "tenant_id": %d, "path": "/api/x?token=s3cr3tT0ken"}' % t for t in [101] * 9 + [102] * 3]
        logs = {"uniex_backend": "\n".join([ok_line] * 30 + bad)}
        docker = healthy_docker()
        docker.logs = logs
        note = self.tick(self.monitor(docker))["notifications"][0]
        self.assertEqual((note["check"], note["severity"], note["state"]), ("errors-backend", "SEV2", "firing"))   # fail_after=1 for rates
        self.assertEqual(note["tenants"], [{"tenant_id": 101, "errors": 9}, {"tenant_id": 102, "errors": 3}])
        self.assertIn("101 (9 errors)", note["text"])
        self.assertTrue(all(m not in json.dumps(note) for m in SECRET_MARKERS + ["token=", "/api/x"]))

    def test_error_rate_thresholds_avoid_noise(self):
        few = ['2026 INFO a {"request_id": "r", "status": 500, "tenant_id": 1}'] * 3 + ['2026 INFO a {"request_id": "r", "status": 200}'] * 2
        busy = ['2026 INFO a {"request_id": "r", "status": 500, "tenant_id": 1}'] * 10 + ['2026 INFO a {"request_id": "r", "status": 200}'] * 990
        for logs in ("\n".join(few), "\n".join(busy), ""):
            docker = healthy_docker()
            docker.logs = {"uniex_backend": logs}
            self.assertEqual(self.tick(self.monitor(docker))["notifications"], [], logs[:20])

    def test_unreadable_logs_say_nothing(self):
        docker = healthy_docker()
        docker.run = lambda *a, timeout=20: (1, "")
        self.assertEqual(self.tick(self.monitor(docker))["notifications"], [])

    def test_disk_and_backup_rules(self):
        full = lambda p: type("U", (), {"used": 96, "total": 100})()  # noqa: E731
        note = self.tick(self.monitor(healthy_docker(), disk_usage=full, read_text=lambda p: "ok 2026-10-28T09:00:00Z"))["notifications"]
        disk = next(n for n in note if n["check"] == "host-disk")
        self.assertEqual((disk["severity"], disk["state"]), ("SEV2", "firing"))                 # critical level escalates
        warn = lambda p: type("U", (), {"used": 88, "total": 100})()  # noqa: E731
        disk = next(n for n in self.tick(self.monitor(healthy_docker(), disk_usage=warn, state={}))["notifications"] if n["check"] == "host-disk")
        self.assertEqual(disk["severity"], "SEV3")
        for text, expect in (("FAILED 2026-10-28T02:00:00Z see backup.log", "FAILED"), (None, "no backup has run"),
                             ("ok 2026-10-20T02:00:00Z", "older than")):
            self.clock[0] = 1_793_181_700.0 + 86400 * 30
            n = next(x for x in self.tick(self.monitor(healthy_docker(), read_text=lambda p, t=text: t, state={}))["notifications"]
                     if x["check"] == "host-backup")
            self.assertIn(expect, n["text"])

    def test_silence_suppresses_delivery_but_not_the_log(self):
        json.dump({"until": self.clock[0] + 3600, "ids": ["backend-liveness"], "reason": "planned work"}, open(self.silence, "w"))
        down = lambda url, t: (None, None, "timeout") if "mainapi" in url or "8000" in url else probe_all_ok(url, t)  # noqa: E731
        results = self.run_cycles({}, healthy_docker(), down, 3)
        suppressed = [n for n in results[2]["notifications"] if n["suppressed"]]
        self.assertEqual([n["check"] for n in suppressed], ["backend-liveness"])
        self.assertEqual(len(self.posted), 1)                                         # only the un-silenced readiness alert
        self.assertTrue(any('"suppressed": true' in line for line in open(self.log)))

    def test_webhook_rules(self):
        notes = lib.make_notification(state="firing", check_id="c", service="s", environment="production", release=None, severity="SEV1",
                                      summary="x", owner="o")
        posted = []
        poster = lambda u, p: posted.append(u) or True  # noqa: E731
        self.assertEqual(lib.deliver(notes, log_path=None, webhook_url="http://plain.example/hook", poster=poster)["delivered"], False)
        self.assertEqual(posted, [])                                                  # never over plain http
        self.assertTrue(lib.deliver(notes, log_path=None, webhook_url="https://x.example/h", poster=poster)["delivered"])
        failing = lib.deliver(notes, log_path=None, webhook_url="https://x.example/h", poster=lambda u, p: False)
        self.assertFalse(failing["delivered"])                                        # a failed POST is reported, not raised
        self.assertIsNone(lib.deliver(notes, log_path=None, webhook_url=None)["delivered"])

    def test_container_summary_never_copies_secrets(self):
        summary = lib.container_summary(inspect_doc())
        self.assertEqual(summary["release"], "abc1234")
        self.assertNotIn("hunter2", json.dumps(summary))

    def test_main_check_config_and_bad_config(self):
        self.assertEqual(um.main(["--config", os.path.join(ROOT, "monitoring", "monitor.json"), "--check-config"]), 0)
        bad = os.path.join(self.tmp, "bad.json")
        open(bad, "w").write("{}")
        self.assertEqual(um.main(["--config", bad, "--check-config"]), 2)

    def test_send_test_notification_is_labelled_and_needs_https(self):
        os.environ["ALERT_WEBHOOK_URL"] = "http://plain.example/hook"
        try:
            self.assertEqual(um.main(["--config", os.path.join(ROOT, "monitoring", "monitor.json"), "--send-test", "--log", self.log]), 1)
        finally:
            del os.environ["ALERT_WEBHOOK_URL"]
        entry = json.loads(open(self.log).read().splitlines()[-1])
        self.assertEqual(entry["state"], "test")
        self.assertIn("TEST", entry["text"])


class PostDeployTests(unittest.TestCase):
    def run_check(self, docker, release="abc1234", timeout=60):
        clock = [0.0]
        check = pdc.Check(CONFIG, docker, release, sleep=lambda s: clock.__setitem__(0, clock[0] + s), now=lambda: clock[0])
        return check.verify(timeout)

    def test_healthy_deploy_passes(self):
        results = self.run_check(healthy_docker())
        self.assertEqual({s: r["ok"] for s, r in results.items()}, {s: True for s in ("backend", "superadmin-backend", "portal", "admin", "super-admin")})

    def test_normal_startup_is_waited_out(self):
        docker = healthy_docker(uniex_backend=[inspect_doc(health="starting"), inspect_doc(health="starting"), inspect_doc()])
        self.assertTrue(all(r["ok"] for r in self.run_check(docker).values()))

    def test_transient_unhealthy_that_recovers_passes_persistent_fails(self):
        flapping = healthy_docker(uniex_portal=[inspect_doc(health="unhealthy"), inspect_doc()])
        self.assertTrue(all(r["ok"] for r in self.run_check(flapping).values()))
        stuck = healthy_docker(uniex_portal=inspect_doc(health="unhealthy"))
        results = self.run_check(stuck, timeout=30)
        self.assertFalse(results["portal"]["ok"])
        self.assertIn("unhealthy", results["portal"]["why"])
        self.assertTrue(results["backend"]["ok"])

    def test_wrong_release_and_missing_container_fail(self):
        results = self.run_check(healthy_docker(uniex_backend=inspect_doc(release="oldrelease")), timeout=20)
        self.assertIn("expected abc1234", results["backend"]["why"])
        results = self.run_check(healthy_docker(uniex_superadmin_backend=None), timeout=20)
        self.assertEqual(results["superadmin-backend"]["why"], "container does not exist")

    def test_backend_that_is_not_ready_fails(self):
        docker = healthy_docker()
        docker.probe_output = staticmethod(lambda c: '503 {"status": "not_ready"}' if c == "uniex_backend" else '200 {"status": "ok"}')
        results = self.run_check(docker, timeout=20)
        self.assertEqual(results["backend"]["why"], "not ready (database unreachable)")

    def test_degraded_cache_is_not_a_failed_deploy(self):
        docker = healthy_docker()
        docker.probe_output = staticmethod(lambda c: '200 {"status": "degraded"}' if c == "uniex_backend" else '200 {"status": "ok"}')
        self.assertTrue(self.run_check(docker)["backend"]["ok"])

    def test_crash_loop_after_start_fails_the_deploy(self):
        docker = healthy_docker(uniex_backend=[inspect_doc(restarts=0), inspect_doc(restarts=2)])
        results = self.run_check(docker)
        self.assertFalse(results["backend"]["ok"])
        self.assertIn("crash loop", results["backend"]["why"])

    def test_announcements_name_failed_services_without_secrets(self):
        results = {"backend": {"ok": False, "why": "not ready (database unreachable)"}, "portal": {"ok": True, "why": "ok"}}
        sent = []
        note = pdc.announce(results, CONFIG, "abcdef1234567890", "https://hooks.example.test/T/B/SECRET", poster=lambda u, p: sent.append(p) or True)
        self.assertEqual((note["state"], note["severity"], note["service"], note["release"]), ("firing", "SEV2", "deployment", "abcdef123456"))
        self.assertIn("backend: not ready", note["text"])
        self.assertEqual(len(sent), 1)
        self.assertNotIn("SECRET", json.dumps(sent[0]))
        ok = pdc.announce({"backend": {"ok": True, "why": "ok"}}, CONFIG, "abcdef1234567890", None)
        self.assertEqual(ok["state"], "info")

    def test_main_exit_codes(self):
        fake = healthy_docker()
        original = pdc.lib.Docker
        pdc.lib.Docker = lambda cmd: fake
        original_sleep = pdc.time.sleep
        pdc.time.sleep = lambda s: None
        try:
            cfg = os.path.join(ROOT, "monitoring", "monitor.json")
            self.assertEqual(pdc.main(["--config", cfg, "--release", "abc1234", "--timeout", "10"]), 0)
            self.assertEqual(pdc.main(["--config", cfg, "--release", "different", "--timeout", "10"]), 1)
        finally:
            pdc.lib.Docker, pdc.time.sleep = original, original_sleep


if __name__ == "__main__":
    unittest.main()
