"""KYC state resolution + booking/payment gating (spec §4/§5).

Pure/isolated tests (in-memory DB, no network) that run directly. They lock the
state machine and the require_kyc_verified gate that booking, payment
create-order, and wallet-pay all depend on.
"""
import datetime
import uuid

import pytest
from fastapi import HTTPException

from app.services import kyc_service


def _mem_session():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.base_class import Base
    import app.models  # noqa: F401 register all models/relationships
    eng = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(eng)
    return sessionmaker(bind=eng)()


def _user(db, role="customer"):
    from app.models.user import User
    u = User(email="k_%s@x.in" % uuid.uuid4().hex[:8], hashed_password="x",
             full_name="K", role=role, tenant_id=1, is_active=True)
    db.add(u); db.commit(); db.refresh(u)
    return u


def _doc(db, uid, dtype, status, expires_at=None):
    from app.models.kyc import KYCDocument
    db.add(KYCDocument(user_id=uid, doc_type=dtype, status=status,
                       is_superseded=False, file_url="/x.jpg", file_name="x.jpg",
                       expires_at=expires_at))
    db.commit()


def test_state_machine():
    db = _mem_session()
    u = _user(db)
    assert kyc_service.get_kyc_state(db, u)["status"] == kyc_service.NOT_SUBMITTED
    _doc(db, u.id, "aadhaar", "pending")
    assert kyc_service.get_kyc_state(db, u)["status"] == kyc_service.PENDING
    # reject the aadhaar
    from app.models.kyc import KYCDocument
    d = db.query(KYCDocument).filter_by(user_id=u.id).first(); d.status = "rejected"; db.commit()
    assert kyc_service.get_kyc_state(db, u)["status"] == kyc_service.REJECTED
    # approve both required docs
    d.status = "approved"; db.commit()
    _doc(db, u.id, "pan", "approved")
    st = kyc_service.get_kyc_state(db, u)
    assert st["status"] == kyc_service.VERIFIED and st["all_approved"] is True


def test_expired_approved_doc_is_not_verified():
    db = _mem_session()
    u = _user(db)
    past = datetime.datetime.utcnow() - datetime.timedelta(days=1)
    _doc(db, u.id, "aadhaar", "approved", expires_at=past)
    _doc(db, u.id, "pan", "approved")
    assert kyc_service.is_kyc_verified(db, u) is False


def test_require_blocks_unverified_customer():
    db = _mem_session()
    u = _user(db)
    with pytest.raises(HTTPException) as ei:
        kyc_service.require_kyc_verified(db, u)
    assert ei.value.status_code == 403
    assert ei.value.detail["code"] == "KYC_REQUIRED"
    assert ei.value.detail["kyc_status"] == kyc_service.NOT_SUBMITTED


def test_require_allows_verified_customer():
    db = _mem_session()
    u = _user(db)
    _doc(db, u.id, "aadhaar", "approved")
    _doc(db, u.id, "pan", "approved")
    kyc_service.require_kyc_verified(db, u)  # must not raise


def test_require_bypasses_staff():
    db = _mem_session()
    u = _user(db, role="operations")
    kyc_service.require_kyc_verified(db, u)  # staff not KYC-gated → no raise
