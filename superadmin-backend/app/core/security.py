"""JWT verification only.

This service never mints tokens (there is no login endpoint here) and never
hashes passwords (there is no User table here). It verifies the signature of
tokens minted by the monolith and trusts the claims embedded in them.

`decode_access_token` is copied verbatim from the monolith
(backend/app/core/security.py) so the two services stay byte-for-byte
compatible on how a token is validated.
"""
from typing import Optional

from jose import JWTError, jwt

from app.core.config import settings


def decode_access_token(token: str) -> Optional[dict]:
    """
    Decode and verify a JWT. Returns the payload dict or None on any error
    (expired, bad signature, malformed).
    """
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except JWTError:
        return None
