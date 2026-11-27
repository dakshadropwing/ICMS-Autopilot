#!/usr/bin/env python3
"""Simulation and Verification Script: Credit Limits, Expiry & Business KYC Review

Tests all scenarios:
1. Business KYC Review: Admin reviews and approves/rejects a business document.
2. Credit Limit Facility:
   - Scenario A: Customer without approved credit facility attempts credit booking -> Rejected (HTTP 400).
   - Scenario B: Customer with expired credit facility attempts credit booking -> Rejected (HTTP 400).
   - Scenario C: Customer with active credit facility but booking exceeds limit -> Rejected (HTTP 400).
   - Scenario D: Customer with active credit facility and sufficient balance -> Booking confirmed directly on credit,
     credit_used incremented by total_price, payment_status set to 'credit_account', status set to 'booked'.
   - Scenario E: Cancellation of credit booking -> credit_used refunded back to customer balance, payment_status set to 'credit_released'.
"""

import sys
import os
import datetime
from decimal import Decimal

# Add backend directory to sys.path
backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from fastapi import HTTPException
from app.database import SessionLocal
from app.models.user import User
from app.models.tenant import Tenant
from app.models.shipment import Shipment
from app.models.kyc import KYCDocument
from app.schemas.shipment import ShipmentCreate
from app.services.shipment_service import create_shipment
from app.api.shipments import _refund_on_cancel
from app.api.business_kyc import review_document, BusinessKYCReviewRequest


def run_simulation():
    db = SessionLocal()
    print("=" * 70)
    print("STARTING SIMULATION: B2B CREDIT FACILITY & BUSINESS KYC REVIEW")
    print("=" * 70)

    try:
        # 1. Setup tenant & admin & test customer
        tenant = db.query(Tenant).filter(Tenant.id == 1).first()
        if not tenant:
            tenant = db.query(Tenant).first()
        tenant_id = tenant.id if tenant else 1

        admin = db.query(User).filter(User.tenant_id == tenant_id, User.role.in_(["admin", "superadmin"])).first()
        if not admin:
            admin = db.query(User).filter(User.role.in_(["admin", "superadmin"])).first()
        assert admin is not None, "No admin user found in database"

        # Find or create a dedicated B2B simulation customer
        test_email = "b2b_credit_sim@uniex.local"
        customer = db.query(User).filter(User.tenant_id == tenant_id, User.email == test_email).first()
        if not customer:
            customer = User(
                tenant_id=tenant_id,
                email=test_email,
                full_name="B2B Enterprise Client Pvt Ltd",
                phone="+919876543210",
                role="customer",
                hashed_password="dummy_hash_for_test",
                is_active=True,
                is_verified=True,
                credit_limit=50000.0,
                credit_used=0.0,
                is_credit_approved=True,
                credit_expiry=datetime.datetime.utcnow() + datetime.timedelta(days=30),
            )
            db.add(customer)
            db.commit()
            db.refresh(customer)

        print(f"Loaded Tenant ID: {tenant_id}")
        print(f"Loaded Admin: {admin.email} (ID: {admin.id})")
        print(f"Loaded B2B Customer: {customer.email} (ID: {customer.id})")

        # -------------------------------------------------------------
        # TEST 1: Business KYC Review Endpoint Test
        # -------------------------------------------------------------
        print("\n" + "-" * 60)
        print("TEST 1: Business Regulatory KYC Verification & Review")
        print("-" * 60)

        # Find or create a business document
        biz_doc = (
            db.query(KYCDocument)
            .filter(KYCDocument.user_id == admin.id, KYCDocument.doc_type == "biz_gst")
            .first()
        )
        if not biz_doc:
            biz_doc = KYCDocument(
                user_id=admin.id,
                doc_type="biz_gst",
                file_url="uploads/kyc/business/gst_cert_sample.pdf",
                file_name="gst_certificate_uniex.pdf",
                mime_type="application/pdf",
                size_bytes=245000,
                status="pending",
                is_superseded=False,
            )
            db.add(biz_doc)
            db.commit()
            db.refresh(biz_doc)

        # Reset to pending
        biz_doc.status = "pending"
        biz_doc.rejection_reason = None
        db.commit()

        # Review: Reject with reason
        reject_req = BusinessKYCReviewRequest(status="rejected", rejection_reason="Illegible GST scan. Please re-upload.")
        res_reject = review_document(
            doc_id=biz_doc.id,
            body=reject_req,
            db=db,
            current_user=admin,
            tenant_id=tenant_id,
        )
        assert res_reject["status"] == "rejected", f"Expected rejected, got {res_reject['status']}"
        assert res_reject["rejection_reason"] == "Illegible GST scan. Please re-upload."
        print(f"✓ Rejection test passed: status={res_reject['status']}, reason='{res_reject['rejection_reason']}'")

        # Review: Approve
        approve_req = BusinessKYCReviewRequest(status="approved")
        res_approve = review_document(
            doc_id=biz_doc.id,
            body=approve_req,
            db=db,
            current_user=admin,
            tenant_id=tenant_id,
        )
        assert res_approve["status"] == "approved", f"Expected approved, got {res_approve['status']}"
        assert res_approve["rejection_reason"] is None
        print(f"✓ Approval test passed: status={res_approve['status']}, reviewer='{res_approve['reviewed_by']}'")

        # -------------------------------------------------------------
        # TEST 2: Credit Limit & Expiry Simulation
        # -------------------------------------------------------------
        print("\n" + "-" * 60)
        print("TEST 2: Credit Facility Enforcement During Booking")
        print("-" * 60)

        # Baseline shipment payload
        base_booking = ShipmentCreate(
            sender_name="B2B Enterprise Shipper",
            sender_phone="+919876543210",
            sender_email="b2b_credit_sim@uniex.local",
            sender_address="Cyber City Tower A, Sector 24",
            sender_city="Gurgaon",
            sender_state="Haryana",
            sender_pincode="122002",
            receiver_name="Consignee Global Tech",
            receiver_phone="+14155552671",
            receiver_email="client@globaltech.us",
            receiver_address="500 Howard Street, Suite 400",
            receiver_city="San Francisco",
            receiver_state="California",
            receiver_pincode="94105",
            receiver_country="United States",
            actual_weight=2.0,
            length=20.0,
            width=15.0,
            height=10.0,
            category="DOCUMENTS",
            item_description="Annual Corporate Audited Reports",
            declared_value=150.0,
            payment_mode="approved_credit",
            courier_name="Atlantic Courier",
        )

        # Scenario A: Customer does NOT have approved credit
        print("\n[Scenario A] Customer has is_credit_approved = False")
        customer.is_credit_approved = False
        customer.credit_limit = 50000.0
        customer.credit_used = 0.0
        customer.credit_expiry = datetime.datetime.utcnow() + datetime.timedelta(days=30)
        db.commit()

        try:
            create_shipment(db, base_booking, customer_id=customer.id, tenant_id=tenant_id, allow_admin_carrier_override=True)
            assert False, "Scenario A failed: Expected HTTPException for unapproved credit!"
        except HTTPException as exc:
            assert exc.status_code == 400
            assert "approved monthly credit facility" in exc.detail
            print(f"✓ Correctly rejected unapproved credit: '{exc.detail}' (HTTP {exc.status_code})")

        # Scenario B: Customer has credit_expiry in the past (EXPIRED)
        print("\n[Scenario B] Customer credit has EXPIRED")
        customer.is_credit_approved = True
        customer.credit_limit = 50000.0
        customer.credit_used = 0.0
        expired_date = datetime.datetime.utcnow() - datetime.timedelta(days=5)
        customer.credit_expiry = expired_date
        db.commit()

        try:
            create_shipment(db, base_booking, customer_id=customer.id, tenant_id=tenant_id, allow_admin_carrier_override=True)
            assert False, "Scenario B failed: Expected HTTPException for expired credit!"
        except HTTPException as exc:
            assert exc.status_code == 400
            assert "credit facility expired" in exc.detail
            print(f"✓ Correctly rejected expired credit: '{exc.detail}' (HTTP {exc.status_code})")

        # Scenario C: Customer has active credit, but credit_limit is exceeded
        print("\n[Scenario C] Credit limit is EXCEEDED (limit: ₹100, price > ₹100)")
        customer.is_credit_approved = True
        customer.credit_limit = 100.0  # Low limit
        customer.credit_used = 0.0
        customer.credit_expiry = datetime.datetime.utcnow() + datetime.timedelta(days=30)
        db.commit()

        try:
            create_shipment(db, base_booking, customer_id=customer.id, tenant_id=tenant_id, allow_admin_carrier_override=True)
            assert False, "Scenario C failed: Expected HTTPException for credit limit exceeded!"
        except HTTPException as exc:
            assert exc.status_code == 400
            assert "Credit limit exceeded" in exc.detail
            print(f"✓ Correctly rejected credit limit exceeded: '{exc.detail}' (HTTP {exc.status_code})")

        # Scenario D: Valid booking within credit limit
        print("\n[Scenario D] Valid booking within credit limit (Limit: ₹100,000, Used: ₹0)")
        customer.is_credit_approved = True
        customer.credit_limit = 100000.0
        customer.credit_used = 0.0
        customer.credit_expiry = datetime.datetime.utcnow() + datetime.timedelta(days=60)
        db.commit()

        initial_used = customer.credit_used
        shipment_out = create_shipment(db, base_booking, customer_id=customer.id, tenant_id=tenant_id, allow_admin_carrier_override=True)
        db.refresh(customer)

        assert shipment_out.payment_mode == "approved_credit", f"Unexpected payment_mode: {shipment_out.payment_mode}"
        assert shipment_out.payment_status == "credit_account", f"Unexpected payment_status: {shipment_out.payment_status}"
        assert shipment_out.status == "booked", f"Expected booked status, got {shipment_out.status}"
        
        expected_used = round(initial_used + shipment_out.total_price, 2)
        actual_used = round(customer.credit_used, 2)
        assert actual_used == expected_used, f"Credit used mismatch: expected {expected_used}, got {actual_used}"

        print(f"✓ Booking created successfully on credit account:")
        print(f"  - Booking Number: {shipment_out.booking_number}")
        print(f"  - Total Price: ₹{shipment_out.total_price}")
        print(f"  - Payment Mode: {shipment_out.payment_mode}")
        print(f"  - Payment Status: {shipment_out.payment_status}")
        print(f"  - Shipment Status: {shipment_out.status}")
        print(f"  - Customer Credit Used: ₹{initial_used} -> ₹{customer.credit_used}")
        print(f"  - Remaining Available Credit: ₹{customer.credit_limit - customer.credit_used}")

        # Scenario E: Cancellation of credit booking refunds credit balance
        print("\n[Scenario E] Cancelling credit booking releases credit balance")
        shipment_db = db.query(Shipment).filter(Shipment.booking_number == shipment_out.booking_number).first()
        prev_status = shipment_db.status
        shipment_db.status = "cancelled"
        cancel_summary = _refund_on_cancel(db, shipment_db, prev_status=prev_status)
        db.commit()
        db.refresh(customer)
        db.refresh(shipment_db)

        assert cancel_summary is not None
        assert cancel_summary.get("credit_restored") is True, f"Expected credit_restored=True, got {cancel_summary}"
        assert shipment_db.payment_status == "credit_released", f"Expected credit_released, got {shipment_db.payment_status}"
        assert round(customer.credit_used, 2) == round(initial_used, 2), f"Credit not restored: expected {initial_used}, got {customer.credit_used}"

        print(f"✓ Cancellation successfully restored customer credit:")
        print(f"  - Payment Status: {shipment_db.payment_status}")
        print(f"  - Customer Credit Used Restored To: ₹{customer.credit_used}")
        print(f"  - Available Balance Restored To: ₹{customer.credit_limit - customer.credit_used}")

        print("\n" + "=" * 70)
        print("ALL SIMULATION SCENARIOS PASSED WITH 100% SUCCESS!")
        print("=" * 70)

    finally:
        db.close()


if __name__ == "__main__":
    run_simulation()
