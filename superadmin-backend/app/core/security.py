"""JWT verification + credential encryption utilities.

This service never mints tokens and never hashes passwords. It verifies the
signature of tokens minted by the monolith and trusts the claims embedded in
them. It also provides Fernet symmetric encryption for storing carrier/payment
API credentials at rest.
"""
import base64
import hashlib
import json
import logging
from typing import Any, Optional

from jose import JWTError, jwt

from app.core.config import settings

_log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# JWT
# ---------------------------------------------------------------------------

def decode_access_token(token: str) -> Optional[dict]:
    """Decode and verify a JWT; return payload or None on any error."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except JWTError:
        return None


# ---------------------------------------------------------------------------
# Credential encryption (Fernet / AES-128-CBC via cryptography library)
# ---------------------------------------------------------------------------

def _get_fernet():
    """Return a Fernet instance keyed from settings.ENCRYPTION_KEY."""
    try:
        from cryptography.fernet import Fernet
    except ImportError:
        raise RuntimeError(
            "cryptography package is required for credential encryption. "
            "Add it to superadmin-backend/requirements.txt."
        )
    raw = settings.ENCRYPTION_KEY.encode()
    # Derive a 32-byte key and base64url-encode it to get a valid Fernet key.
    key32 = hashlib.sha256(raw).digest()
    fernet_key = base64.urlsafe_b64encode(key32)
    return Fernet(fernet_key)


def encrypt_credentials(data: dict) -> str:
    """JSON-encode *data* and encrypt it; return the ciphertext string."""
    if not settings.ENCRYPTION_KEY:
        return json.dumps(data)
    try:
        f = _get_fernet()
        return f.encrypt(json.dumps(data).encode()).decode()
    except Exception:
        _log.exception("Failed to encrypt credentials; storing plaintext as fallback")
        return json.dumps(data)


def decrypt_credentials(ciphertext: str) -> dict:
    """Decrypt a previously-encrypted credentials blob; return the dict."""
    if not ciphertext:
        return {}
    if not settings.ENCRYPTION_KEY:
        try:
            return json.loads(ciphertext)
        except Exception:
            return {}
    try:
        f = _get_fernet()
        return json.loads(f.decrypt(ciphertext.encode()).decode())
    except Exception:
        # Legacy plaintext fallback — migrate automatically on next write.
        try:
            return json.loads(ciphertext)
        except Exception:
            return {}


def mask_credentials(data: dict) -> dict:
    """Return *data* with secret-looking keys replaced by '***'."""
    SECRET_KEYS = {"api_key", "api_secret", "secret", "password", "token",
                   "webhook_secret", "client_secret", "private_key", "access_token"}
    return {k: ("***" if k.lower() in SECRET_KEYS else v) for k, v in data.items()}


def safe_credentials_out(raw_encrypted: str) -> dict:
    """Decrypt and mask credentials for API responses."""
    return mask_credentials(decrypt_credentials(raw_encrypted))
