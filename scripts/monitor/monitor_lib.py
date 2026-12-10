"""Shared pieces of the UniEx monitor and the post-deploy check (standard library only; see docs/operations/MONITORING_AND_ALERTING.md).

Nothing here reads or prints secrets: probes fetch only the health endpoints; container inspection extracts only the RELEASE
variable and state fields; alert notifications carry service, environment, release, severity, counts and tenant ids, never log
lines, request data or error text from the services. The webhook URL (a secret) is read from the environment and never logged.
"""
import json
import os
import re
import shlex
import socket
import ssl
import subprocess
import time
import urllib.error
import urllib.request
from typing import Callable, Dict, List, Optional, Tuple

SEVERITIES = ("SEV1", "SEV2", "SEV3")


class ConfigError(Exception):
    pass


# ── configuration ───────────────────────────────────────────────────────────

def load_config(path: str) -> dict:
    with open(os.path.expanduser(path)) as fh:
        cfg = json.load(fh)
    validate_config(cfg)
    return cfg


def validate_config(cfg: dict) -> None:
    """Reject a configuration that could silently never alert."""
    errors = []
    ids = set()

    def check_severity(where, sev):
        if sev not in SEVERITIES:
            errors.append(f"{where}: severity must be one of {SEVERITIES}")

    for key in ("environment", "defaults", "http_targets", "containers", "error_rate", "host", "deploy"):
        if key not in cfg:
            errors.append(f"missing section {key}")
    d = cfg.get("defaults", {})
    for key in ("timeout_seconds", "fail_after", "recover_after"):
        if not isinstance(d.get(key), int) or d[key] < 1:
            errors.append(f"defaults.{key} must be a positive integer")
    for sev in SEVERITIES:
        if not isinstance(d.get("reminder_minutes", {}).get(sev), int):
            errors.append(f"defaults.reminder_minutes.{sev} missing")
    for t in cfg.get("http_targets", []):
        for key in ("id", "service", "check", "severity", "owner"):
            if not t.get(key):
                errors.append(f"http target {t.get('id')}: missing {key}")
        check_severity(f"http target {t.get('id')}", t.get("severity"))
        if not (t.get("public_url") or t.get("local_url")):
            errors.append(f"http target {t.get('id')}: needs public_url and/or local_url")
        for key in ("public_url",):
            if t.get(key) and not t[key].startswith("https://"):
                errors.append(f"http target {t.get('id')}: public_url must be https")
        if not (t.get("expect_json") or t.get("expect_json_any")):
            errors.append(f"http target {t.get('id')}: needs expect_json or expect_json_any")
        ids.add(t.get("id"))
    for c in cfg.get("containers", []):
        for key in ("id", "service", "container", "severity", "owner"):
            if not c.get(key):
                errors.append(f"container {c.get('id')}: missing {key}")
        check_severity(f"container {c.get('id')}", c.get("severity"))
        ids.add(c.get("id"))
    for r in cfg.get("error_rate", {}).get("rules", []):
        check_severity(f"error rule {r.get('id')}", r.get("severity"))
        if not (isinstance(r.get("min_errors"), int) and r["min_errors"] >= 1 and 0 < r.get("min_percent", 0) <= 100):
            errors.append(f"error rule {r.get('id')}: min_errors >= 1 and 0 < min_percent <= 100 required")
        ids.add(r.get("id"))
    for key in ("disk", "backup"):
        h = cfg.get("host", {}).get(key)
        if h:
            check_severity(f"host {key}", h.get("severity"))
            ids.add(h.get("id"))
    for sid in cfg.get("deploy", {}).get("services", []):
        if sid not in ids:
            errors.append(f"deploy.services names unknown id {sid}")
    if errors:
        raise ConfigError("; ".join(errors))


# ── process / http helpers ──────────────────────────────────────────────────

class Docker:
    """Thin wrapper so tests can substitute a fake. `command` may be 'docker' or 'sudo docker'."""

    def __init__(self, command: str = "docker"):
        self.command = shlex.split(command)

    def run(self, *args: str, timeout: int = 20) -> Tuple[int, str]:
        try:
            proc = subprocess.run(self.command + list(args), capture_output=True, text=True, timeout=timeout)
            return proc.returncode, proc.stdout
        except (subprocess.TimeoutExpired, FileNotFoundError):
            return 124, ""

    def inspect(self, container: str) -> Optional[dict]:
        rc, out = self.run("inspect", container)
        if rc != 0:
            return None
        try:
            return json.loads(out)[0]
        except (ValueError, IndexError):
            return None


def container_summary(info: Optional[dict]) -> dict:
    """Only state fields and the RELEASE variable are read from `docker inspect` (it also contains secrets: never copied)."""
    if not info:
        return {"exists": False}
    state = info.get("State", {})
    release = None
    for env in info.get("Config", {}).get("Env", []) or []:
        if env.startswith("RELEASE="):
            release = env.split("=", 1)[1]
    return {
        "exists": True,
        "running": bool(state.get("Running")),
        "restarting": bool(state.get("Restarting")),
        "health": (state.get("Health") or {}).get("Status"),   # healthy / unhealthy / starting / None (no health check)
        "restart_count": int(info.get("RestartCount", 0)),
        "started_at": state.get("StartedAt"),
        "release": release,
    }


def http_probe(url: str, timeout: float = 5.0, opener: Optional[Callable] = None) -> Tuple[Optional[int], Optional[dict], Optional[str]]:
    """GET `url`. Returns (status, json_or_None, error_kind). error_kind: timeout/connection/tls/invalid-json/None."""
    opener = opener or (lambda req, t: urllib.request.urlopen(req, timeout=t))  # noqa: S310
    req = urllib.request.Request(url, headers={"User-Agent": "uniex-monitor/1"})
    try:
        with opener(req, timeout) as resp:
            status, body = resp.status, resp.read(4096)
    except urllib.error.HTTPError as exc:
        status, body = exc.code, exc.read(4096)
    except (socket.timeout, TimeoutError):
        return None, None, "timeout"
    except ssl.SSLError:
        return None, None, "tls"
    except urllib.error.URLError as exc:
        return None, None, "timeout" if isinstance(exc.reason, (socket.timeout, TimeoutError)) else (
            "tls" if isinstance(exc.reason, ssl.SSLError) else "connection")
    except OSError:
        return None, None, "connection"
    try:
        return status, json.loads(body or b"null"), None
    except ValueError:
        return status, None, "invalid-json"


def evaluate_http(target: dict, status, body, error) -> Tuple[Optional[bool], str]:
    """(ok, reason). ok=None means "not applicable" (endpoint not deployed yet): neither a failure nor a recovery."""
    if error and error != "invalid-json":
        return False, error
    if status in target.get("skip_if_status", []):
        return None, f"http {status} (endpoint not deployed)"
    if error:
        return False, error
    if status != 200 and status != 503:
        return False, f"http {status}"
    expected = target.get("expect_json_any") or [target.get("expect_json")]
    if status == 503:
        return False, "http 503"
    if isinstance(body, dict) and any(all(body.get(k) == v for k, v in exp.items()) for exp in expected):
        return True, "ok"
    return False, "unexpected response"


def text_probe(url: str, timeout: float = 5.0, opener: Optional[Callable] = None) -> Tuple[Optional[int], str, Optional[str]]:
    """GET plain-text URL (e.g. Prometheus /api/metrics). Returns (status, text_body, error_kind)."""
    opener = opener or (lambda req, t: urllib.request.urlopen(req, timeout=t))  # noqa: S310
    req = urllib.request.Request(url, headers={"User-Agent": "uniex-monitor/1"})
    try:
        with opener(req, timeout) as resp:
            return resp.status, resp.read(65536).decode("utf-8", errors="replace"), None
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read(8192).decode("utf-8", errors="replace"), None
    except (socket.timeout, TimeoutError):
        return None, "", "timeout"
    except ssl.SSLError:
        return None, "", "tls"
    except urllib.error.URLError:
        return None, "", "connection"
    except OSError:
        return None, "", "connection"


def parse_prometheus_metrics(text: str) -> Dict[str, float]:
    """Extract unlabelled or summed numeric metric gauges/counters from Prometheus text output."""
    parsed: Dict[str, float] = {}
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        metric_token, val_token = parts[0], parts[1]
        base_name = metric_token.split("{", 1)[0]
        try:
            num = float(val_token)
        except ValueError:
            continue
        if "{" not in metric_token:
            parsed[base_name] = num
        else:
            parsed.setdefault(base_name, 0.0)
            parsed[base_name] += num
    return parsed


# ── request-log analysis (error rate, affected tenants) ─────────────────────

_JSON_TAIL = re.compile(r"(\{.*\})\s*$")


def parse_request_log(lines: List[str]) -> dict:
    """Counts only. Reads the structured request log lines (status, tenant_id, route) and the sanitized `uniex.errors` events."""
    total = errors = 0
    tenants: Dict[int, int] = {}
    error_events = 0
    fingerprints: Dict[str, int] = {}
    for line in lines:
        m = _JSON_TAIL.search(line)
        if not m:
            continue
        try:
            rec = json.loads(m.group(1))
        except ValueError:
            continue
        if rec.get("event") == "error" and rec.get("level") == "error":
            error_events += 1
            fp = str(rec.get("fingerprint", ""))[:12]
            fingerprints[fp] = fingerprints.get(fp, 0) + 1
            continue
        status = rec.get("status")
        if not isinstance(status, int) or "request_id" not in rec:
            continue
        total += 1
        if status >= 500:
            errors += 1
            tenant = rec.get("tenant_id")
            if isinstance(tenant, int):
                tenants[tenant] = tenants.get(tenant, 0) + 1
    return {"total": total, "errors": errors, "tenants": tenants, "error_events": error_events, "fingerprints": fingerprints}


def top_tenants(tenants: Dict[int, int], n: int) -> List[dict]:
    return [{"tenant_id": t, "errors": c} for t, c in sorted(tenants.items(), key=lambda kv: (-kv[1], kv[0]))[:n]]


# ── alert state machine ─────────────────────────────────────────────────────

class AlertEngine:
    """Per-check state. Fires after `fail_after` consecutive failures, resolves after `recover_after` consecutive successes,
    reminds while still firing. A single failure, or a flapping check, never pages."""

    def __init__(self, state: Optional[dict] = None):
        self.state = state if state is not None else {}

    def update(self, check_id: str, ok: Optional[bool], *, severity: str, fail_after: int, recover_after: int,
               reminder_minutes: int, now: float) -> Optional[str]:
        """Returns None, 'firing', 'reminder' or 'resolved'. ok=None leaves the state untouched."""
        st = self.state.setdefault(check_id, {"fails": 0, "oks": 0, "firing": False, "since": None, "last_notified": None})
        if ok is None:
            return None
        if ok:
            st["oks"] += 1
            st["fails"] = 0
            if st["firing"] and st["oks"] >= recover_after:
                st["firing"] = False
                return "resolved"
            return None
        st["fails"] += 1
        st["oks"] = 0
        if not st["firing"] and st["fails"] >= fail_after:
            st["firing"], st["since"], st["last_notified"] = True, now, now
            return "firing"
        if st["firing"] and reminder_minutes and now - (st["last_notified"] or now) >= reminder_minutes * 60:
            st["last_notified"] = now
            return "reminder"
        return None

    def downtime_minutes(self, check_id: str, now: float) -> Optional[int]:
        since = self.state.get(check_id, {}).get("since")
        return int((now - since) // 60) if since else None


def load_state(path: str) -> dict:
    try:
        with open(os.path.expanduser(path)) as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def save_state(path: str, state: dict) -> None:
    path = os.path.expanduser(path)
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as fh:
        json.dump(state, fh)
    os.replace(tmp, path)


# ── notifications ───────────────────────────────────────────────────────────

def make_notification(*, state: str, check_id: str, service: str, environment: str, release: Optional[str], severity: str,
                      summary: str, owner: str, tenants: Optional[List[dict]] = None, downtime_minutes: Optional[int] = None) -> dict:
    icon = {"firing": "FIRING", "reminder": "STILL FIRING", "resolved": "RESOLVED", "test": "TEST", "info": "INFO"}[state]
    tenant_text = ""
    if tenants:
        tenant_text = " Affected tenants: " + ", ".join(f"{t['tenant_id']} ({t['errors']} errors)" for t in tenants) + "."
    down = f" Down for about {downtime_minutes} min." if state == "resolved" and downtime_minutes is not None else ""
    text = f"[{severity}] {icon} {service} ({environment}{', release ' + release if release else ''}): {summary}.{tenant_text}{down}"
    return {"text": text, "state": state, "check": check_id, "service": service, "environment": environment,
            "release": release, "severity": severity, "owner": owner, "tenants": tenants or [], "summary": summary,
            "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}


def post_json(url: str, payload: dict, timeout: float = 5.0) -> bool:
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}, method="POST")
    try:
        urllib.request.urlopen(req, timeout=timeout).read()  # noqa: S310
        return True
    except Exception:  # noqa: BLE001
        return False


def deliver(notification: dict, *, log_path: Optional[str], webhook_url: Optional[str], allow_insecure: bool = False,
            poster: Callable = post_json, suppressed: bool = False) -> dict:
    """Always append to the local alert log; POST to the webhook when configured and not silenced. Returns what happened."""
    result = {"logged": False, "delivered": None}
    entry = dict(notification, suppressed=suppressed)
    if log_path:
        path = os.path.expanduser(log_path)
        os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        with os.fdopen(fd, "a") as fh:
            fh.write(json.dumps(entry, sort_keys=True) + "\n")
        result["logged"] = True
    if webhook_url and not suppressed:
        if not (webhook_url.startswith("https://") or (allow_insecure and webhook_url.startswith("http://"))):
            result["delivered"] = False  # refuse to send alerts over plain http (the URL embeds a secret)
        else:
            result["delivered"] = bool(poster(webhook_url, notification))
    return result


def silence_active(path: Optional[str], check_id: str, now: float) -> bool:
    """A silence file {"until": epoch, "ids": [...] or ["*"], "reason": "..."} suppresses notifications (never the logging)."""
    if not path:
        return False
    try:
        with open(os.path.expanduser(path)) as fh:
            s = json.load(fh)
    except (OSError, ValueError):
        return False
    return float(s.get("until", 0)) > now and ("*" in s.get("ids", []) or check_id in s.get("ids", []))
