"""Symmetric encryption for secrets that must be read back in plaintext
(unlike passwords/reset tokens, which are one-way hashed).

Used for MFA TOTP secrets: the server must recover the plaintext secret on
every login to compute the expected code, so hashing isn't an option --
but storing it in the clear (the prior behavior) means a database dump
hands over every superadmin's second factor. Fernet (AES-128-CBC + HMAC,
via the `cryptography` package already pulled in by python-jose) fixes that.
"""
import base64
import hashlib
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


@lru_cache(maxsize=1)
def _fernet() -> Fernet:
    # MFA_ENCRYPTION_KEY (if set) is used directly; otherwise derive a key
    # from JWT_SECRET so existing deployments don't need a new env var to
    # keep working. Either way, SHA-256 gives Fernet the 32 raw bytes it
    # needs, base64-encoded as it expects.
    key_material = settings.MFA_ENCRYPTION_KEY or settings.JWT_SECRET
    derived = hashlib.sha256(key_material.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(derived))


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        raise ValueError("MFA secret could not be decrypted -- MFA_ENCRYPTION_KEY/JWT_SECRET may have changed.")
