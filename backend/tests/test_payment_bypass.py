"""
Regression tests for the payment bypass fix.

These tests verify that the 'mock_' prefix on razorpay IDs only bypasses
signature verification in development mode, NOT in production.

Fixed lines:
  Line 257 (wallet top-up):
    BEFORE: if MOCK_MODE or razorpay_order_id.startswith("mock_"):
    AFTER:  if MOCK_MODE or (not settings.is_production and razorpay_order_id.startswith("mock_")):

  Line 314 (shipment payment):
    BEFORE: if MOCK_MODE or razorpay_order_id.startswith("mock_") or razorpay_payment_id.startswith("mock_"):
    AFTER:  if MOCK_MODE or (not settings.is_production and (razorpay_order_id.startswith("mock_") or razorpay_payment_id.startswith("mock_"))):
"""
import importlib
import sys
import types
from unittest.mock import MagicMock, patch, PropertyMock

import pytest
from fastapi import HTTPException


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_settings(*, is_production: bool, mock_mode: bool = False):
    """Return a settings-like object with the minimal attributes used by the service."""
    s = MagicMock()
    s.is_production = is_production
    s.PAYMENT_MOCK_MODE = mock_mode
    s.RAZORPAY_KEY_ID = "key_id_test"
    s.RAZORPAY_KEY_SECRET = "key_secret_test"
    s.ENV = "production" if is_production else "development"
    return s


def _make_db(*, existing_txn=None, existing_shipment=None):
    """Return a minimal DB session mock."""
    db = MagicMock()
    query_mock = MagicMock()
    filter_mock = MagicMock()
    filter_mock.first.return_value = existing_txn or existing_shipment
    query_mock.filter.return_value = filter_mock
    db.query.return_value = query_mock
    return db


# ---------------------------------------------------------------------------
# Import the module under test — it is already imported by conftest, but we
# will patch module-level names directly on the already-imported module object.
# ---------------------------------------------------------------------------

import app.services.payment_service as payment_service  # noqa: E402


# ===========================================================================
# Tests for verify_wallet_topup (line 257 branch)
# ===========================================================================

class TestWalletTopupBypassBranch:
    """The 'mock_' prefix on the order ID must only bypass in non-production."""

    def test_production_mock_prefix_reaches_hmac_check(self):
        """
        PRODUCTION + MOCK_MODE=False + order_id starts with 'mock_'
        → must NOT skip verification; the hmac check should raise 400.
        """
        prod_settings = _make_settings(is_production=True, mock_mode=False)
        db = _make_db(existing_txn=None)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", prod_settings),
            patch.object(payment_service, "_keys_present", True),
            patch.object(payment_service, "RAZORPAY_KEY_SECRET", "test_secret"),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_wallet_topup(
                    razorpay_order_id="mock_anything",
                    razorpay_payment_id="pay_real",
                    razorpay_signature="bad_signature",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                    amount_hint=100.0,
                )
            # Must be rejected by the signature check, not granted by the mock bypass
            assert exc_info.value.status_code == 400
            assert "signature" in exc_info.value.detail.lower()

    def test_development_mock_prefix_skips_to_mock_handling(self):
        """
        DEVELOPMENT + MOCK_MODE=False + order_id starts with 'mock_'
        → must skip signature verification and use amount_hint directly.
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)
        db = _make_db(existing_txn=None)

        fake_wallet_txn = MagicMock()

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
            patch("app.services.wallet_service.credit_wallet", return_value=fake_wallet_txn),
        ):
            result = payment_service.verify_wallet_topup(
                razorpay_order_id="mock_anything",
                razorpay_payment_id="",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
                amount_hint=200.0,
            )
        assert result is fake_wallet_txn

    def test_mock_mode_true_always_skips_verification(self):
        """
        MOCK_MODE=True (explicitly set) → bypass works regardless of environment.
        """
        prod_settings = _make_settings(is_production=True, mock_mode=True)
        db = _make_db(existing_txn=None)

        fake_wallet_txn = MagicMock()

        with (
            patch.object(payment_service, "MOCK_MODE", True),
            patch.object(payment_service, "settings", prod_settings),
            patch.object(payment_service, "_keys_present", True),
            patch("app.services.wallet_service.credit_wallet", return_value=fake_wallet_txn),
        ):
            result = payment_service.verify_wallet_topup(
                razorpay_order_id="real_order_id",
                razorpay_payment_id="",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
                amount_hint=500.0,
            )
        assert result is fake_wallet_txn

    def test_development_non_mock_prefix_goes_through_verification(self):
        """
        DEVELOPMENT + MOCK_MODE=False + order_id does NOT start with 'mock_'
        → real signature verification is performed (and fails with wrong sig).
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)
        db = _make_db(existing_txn=None)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
            patch.object(payment_service, "RAZORPAY_KEY_SECRET", "test_secret"),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_wallet_topup(
                    razorpay_order_id="real_order_id",
                    razorpay_payment_id="pay_real",
                    razorpay_signature="wrong_sig",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                    amount_hint=None,
                )
            assert exc_info.value.status_code == 400
            assert "signature" in exc_info.value.detail.lower()

    def test_idempotency_returns_existing_transaction(self):
        """
        If a WalletTransaction for the same order already exists, it is returned
        immediately regardless of mode — no bypass logic runs at all.
        """
        dev_settings = _make_settings(is_production=False)
        existing = MagicMock()
        db = _make_db(existing_txn=existing)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
        ):
            result = payment_service.verify_wallet_topup(
                razorpay_order_id="mock_anything",
                razorpay_payment_id="",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
                amount_hint=100.0,
            )
        assert result is existing


# ===========================================================================
# Tests for verify_and_capture (line 314 branch)
# ===========================================================================

class TestVerifyAndCaptureBypassBranch:
    """The 'mock_' prefix must only bypass signature verification in non-production."""

    def _make_shipment_db(self, shipment):
        """DB mock that returns the given shipment from a chained query."""
        db = MagicMock()
        filter_mock = MagicMock()
        filter_mock.first.return_value = shipment
        query_mock = MagicMock()
        query_mock.filter.return_value = filter_mock
        db.query.return_value = query_mock
        return db

    def test_production_mock_order_id_reaches_hmac_check(self):
        """
        PRODUCTION + MOCK_MODE=False + order_id starts with 'mock_'
        → hmac check runs and rejects with 400 Invalid payment signature.
        """
        prod_settings = _make_settings(is_production=True, mock_mode=False)
        db = self._make_shipment_db(None)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", prod_settings),
            patch.object(payment_service, "_keys_present", True),
            patch.object(payment_service, "RAZORPAY_KEY_SECRET", "test_secret"),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_and_capture(
                    razorpay_order_id="mock_anything",
                    razorpay_payment_id="pay_real",
                    razorpay_signature="bad_sig",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                )
            assert exc_info.value.status_code == 400
            assert "signature" in exc_info.value.detail.lower()

    def test_production_mock_payment_id_reaches_hmac_check(self):
        """
        PRODUCTION + MOCK_MODE=False + payment_id starts with 'mock_'
        → hmac check runs and rejects.
        """
        prod_settings = _make_settings(is_production=True, mock_mode=False)
        db = self._make_shipment_db(None)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", prod_settings),
            patch.object(payment_service, "_keys_present", True),
            patch.object(payment_service, "RAZORPAY_KEY_SECRET", "test_secret"),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_and_capture(
                    razorpay_order_id="real_order_id",
                    razorpay_payment_id="mock_pay",
                    razorpay_signature="bad_sig",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                )
            assert exc_info.value.status_code == 400
            assert "signature" in exc_info.value.detail.lower()

    def test_development_mock_order_id_skips_to_mock_handling(self):
        """
        DEVELOPMENT + MOCK_MODE=False + order_id starts with 'mock_'
        → jumps to mock handling (queries DB for shipment, marks paid).
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)

        shipment = MagicMock()
        shipment.status = "payment_pending"
        shipment.payment_status = "unpaid"
        db = self._make_shipment_db(shipment)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
        ):
            result = payment_service.verify_and_capture(
                razorpay_order_id="mock_anything",
                razorpay_payment_id="mock_pay",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
            )
        # The function returns the shipment after marking it paid
        assert result is shipment
        assert shipment.payment_status == "paid"

    def test_development_mock_payment_id_skips_to_mock_handling(self):
        """
        DEVELOPMENT + MOCK_MODE=False + payment_id starts with 'mock_'
        → jumps to mock handling.
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)

        shipment = MagicMock()
        shipment.status = "booked"
        shipment.payment_status = "unpaid"
        db = self._make_shipment_db(shipment)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
        ):
            result = payment_service.verify_and_capture(
                razorpay_order_id="real_order_id",
                razorpay_payment_id="mock_pay",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
            )
        assert result is shipment
        assert shipment.payment_status == "paid"

    def test_mock_mode_true_bypasses_regardless_of_environment(self):
        """
        MOCK_MODE=True → mock handling is applied in any environment (production or dev).
        """
        # Simulate a scenario where settings.is_production=True but MOCK_MODE=True
        prod_settings = _make_settings(is_production=True, mock_mode=True)

        shipment = MagicMock()
        shipment.status = "payment_pending"
        shipment.payment_status = "unpaid"
        db = self._make_shipment_db(shipment)

        with (
            patch.object(payment_service, "MOCK_MODE", True),
            patch.object(payment_service, "settings", prod_settings),
            patch.object(payment_service, "_keys_present", True),
        ):
            result = payment_service.verify_and_capture(
                razorpay_order_id="real_order_id",
                razorpay_payment_id="real_pay_id",
                razorpay_signature="",
                db=db,
                customer_id=1,
                tenant_id=1,
            )
        assert result is shipment
        assert shipment.payment_status == "paid"

    def test_development_real_order_id_goes_through_verification(self):
        """
        DEVELOPMENT + MOCK_MODE=False + neither ID starts with 'mock_'
        → real signature verification runs (fails with bad sig).
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)
        db = self._make_shipment_db(None)

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
            patch.object(payment_service, "RAZORPAY_KEY_SECRET", "test_secret"),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_and_capture(
                    razorpay_order_id="real_order_id",
                    razorpay_payment_id="pay_real",
                    razorpay_signature="wrong_sig",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                )
            assert exc_info.value.status_code == 400
            assert "signature" in exc_info.value.detail.lower()

    def test_development_mock_shipment_not_found_raises_404(self):
        """
        DEVELOPMENT + mock_ prefix, but no shipment found in DB → 404.
        """
        dev_settings = _make_settings(is_production=False, mock_mode=False)
        db = self._make_shipment_db(None)  # no shipment returned

        with (
            patch.object(payment_service, "MOCK_MODE", False),
            patch.object(payment_service, "settings", dev_settings),
            patch.object(payment_service, "_keys_present", True),
        ):
            with pytest.raises(HTTPException) as exc_info:
                payment_service.verify_and_capture(
                    razorpay_order_id="mock_anything",
                    razorpay_payment_id="mock_pay",
                    razorpay_signature="",
                    db=db,
                    customer_id=1,
                    tenant_id=1,
                )
            assert exc_info.value.status_code == 404
