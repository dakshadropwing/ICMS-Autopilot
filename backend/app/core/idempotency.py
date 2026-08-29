import hashlib
import json
from typing import Optional, Tuple, Any
from fastapi import HTTPException, Response
from sqlalchemy.orm import Session
from app.models.idempotency import IdempotencyRecord


def compute_request_hash(body_bytes: bytes) -> str:
    return hashlib.sha256(body_bytes or b"").hexdigest()


def get_cached_idempotency_response(
    db: Session,
    user_id: int,
    endpoint: str,
    idempotency_key: Optional[str],
    body_bytes: bytes = b"",
) -> Optional[Tuple[int, Any]]:
    if not idempotency_key:
        return None

    record = (
        db.query(IdempotencyRecord)
        .filter(IdempotencyRecord.key == idempotency_key)
        .first()
    )
    if not record:
        return None

    req_hash = compute_request_hash(body_bytes)
    if record.request_hash != req_hash:
        raise HTTPException(
            status_code=409,
            detail="Idempotency key reused with different request payload",
        )

    try:
        data = json.loads(record.response_body)
    except Exception:
        data = record.response_body

    return record.response_status, data


def save_idempotency_response(
    db: Session,
    user_id: int,
    endpoint: str,
    idempotency_key: Optional[str],
    body_bytes: bytes,
    response_status: int,
    response_data: Any,
):
    if not idempotency_key:
        return

    req_hash = compute_request_hash(body_bytes)
    if isinstance(response_data, (dict, list)):
        body_str = json.dumps(response_data, default=str)
    else:
        body_str = str(response_data)

    rec = IdempotencyRecord(
        key=idempotency_key,
        user_id=user_id,
        endpoint=endpoint,
        request_hash=req_hash,
        response_status=response_status,
        response_body=body_str,
    )
    db.add(rec)
    db.commit()
