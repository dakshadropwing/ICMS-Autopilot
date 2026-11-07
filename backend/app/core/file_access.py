"""Safe access to uploaded files: path containment, short-lived signed links, log redaction.

KYC documents and other uploads live under `settings.UPLOAD_DIR`. Nothing here serves a file; it
gives the serving endpoints the three things they need to do it safely:

* `resolve_in_root` - turn an untrusted relative path into a real path that is provably inside a root
  (rejects traversal, encoded traversal, absolute paths, symlink escapes and sibling-prefix paths).
* `sign_file_token` / `verify_file_token` - HMAC-signed, expiring tokens bound to a document, the
  user it was issued to and that user's tenant, so a link can be used by a browser tab or an
  iframe (which cannot send an Authorization header) without the file ever being public.
* `redact_sensitive_path` - what the access log is allowed to say about a document URL.

Document paths and tokens are treated as sensitive: they are never written to logs in clear.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from typing import Any, Dict, Optional

from app.core.config import settings

# How long a signed document link stays valid. Short on purpose: the admin/portal pages fetch the KYC
# list (which carries fresh links) when they load, so a link only has to outlive one preview.
SIGNED_URL_TTL_SECONDS = 600

_MAX_PATH_LEN = 1024
_DRIVE_PREFIX = re.compile(r"^[A-Za-z]:")
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


class UnsafePathError(ValueError):
    """The requested path is not a safe, contained, relative path."""


def resolve_in_root(root: str, relative_path: str) -> str:
    """Return the real path of `relative_path` under `root`, or raise `UnsafePathError`.

    Strict on purpose: the stored files are named by us (`<uuid>.<ext>` under `kyc/<user id>/`), so
    anything unusual in a request is an attack or a bug rather than something to be "fixed up".
    """
    if not isinstance(relative_path, str) or not relative_path:
        raise UnsafePathError("empty path")
    if len(relative_path) > _MAX_PATH_LEN or _CONTROL_CHARS.search(relative_path):
        raise UnsafePathError("invalid characters")
    # A literal '%' means the path was encoded twice (the framework has already decoded it once):
    # '%2e%2e', '%252e%252e', '..%2f' and friends. Stored names never contain one.
    if "%" in relative_path:
        raise UnsafePathError("encoded path")
    if "\\" in relative_path:
        raise UnsafePathError("backslash in path")
    if relative_path.startswith("/") or _DRIVE_PREFIX.match(relative_path):
        raise UnsafePathError("absolute path")
    parts = relative_path.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise UnsafePathError("traversal or empty segment")

    root_real = os.path.realpath(root)
    target = os.path.realpath(os.path.join(root_real, *parts))  # resolves symlinks
    # commonpath compares whole path components, so "/data/uploads_evil" is not inside "/data/uploads".
    try:
        inside = os.path.commonpath([root_real, target]) == root_real
    except ValueError:  # different drives / mixed absolute and relative
        inside = False
    if not inside or target == root_real:
        raise UnsafePathError("outside storage root")
    return target


def is_within_root(root: str, absolute_path: str) -> bool:
    """True if an absolute path (e.g. a stored `storage_path`) really lies inside `root`."""
    if not absolute_path:
        return False
    root_real = os.path.realpath(root)
    target = os.path.realpath(absolute_path)
    try:
        return os.path.commonpath([root_real, target]) == root_real and target != root_real
    except ValueError:
        return False


# ── signed links ────────────────────────────────────────────────────────────

def _key() -> bytes:
    # Derived, so the raw JWT secret is never used directly as a MAC key for a different purpose.
    return hashlib.sha256(("kyc-file-link-v1:" + settings.JWT_SECRET).encode("utf-8")).digest()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign_file_token(payload: Dict[str, Any], ttl_seconds: int = SIGNED_URL_TTL_SECONDS, now: Optional[float] = None) -> str:
    body = dict(payload)
    body["exp"] = int((now if now is not None else time.time()) + ttl_seconds)
    raw = json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = hmac.new(_key(), raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(signature)}"


def verify_file_token(token: str, now: Optional[float] = None) -> Optional[Dict[str, Any]]:
    """The token's payload if the signature is valid and it has not expired, else None."""
    try:
        raw_b64, sig_b64 = token.split(".", 1)
        raw = _unb64(raw_b64)
        expected = hmac.new(_key(), raw, hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _unb64(sig_b64)):
            return None
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict) or int(payload.get("exp", 0)) < (now if now is not None else time.time()):
            return None
        return payload
    except Exception:
        return None


# ── log hygiene ─────────────────────────────────────────────────────────────

# URL prefixes whose remainder identifies (or authorises access to) a stored document.
SENSITIVE_PATH_PREFIXES = (
    "/api/kyc/file/",
    "/api/kyc/signed/",
    "/uploads/",
    "/api/uploads/",
)


def redact_sensitive_path(path: str) -> str:
    """`/api/kyc/file/kyc/12/abc.pdf` -> `/api/kyc/file/[redacted]`; other paths unchanged."""
    for prefix in SENSITIVE_PATH_PREFIXES:
        if path.startswith(prefix):
            return prefix + "[redacted]"
    return path


def is_sensitive_path(path: str) -> bool:
    return any(path.startswith(prefix) for prefix in SENSITIVE_PATH_PREFIXES)


def path_fingerprint(path: str) -> str:
    """Short, non-reversible reference to a requested path, for correlating denied attempts."""
    return hashlib.sha256(path.encode("utf-8", "ignore")).hexdigest()[:16]
