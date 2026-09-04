import os
import sys
import pytest
import hmac
import hashlib
import json
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.abspath('.'))

from app.main import app
from app.database import SessionLocal
from app.models.tenant import Tenant
from app.models.user import User
from app.models.shipment import Shipment
from app.core.security import get_password_hash

client = TestClient(app)

WEBHOOK_SECRET = "test_webhook_secret"

@pytest.fixture(scope="module")
def db():
    session = SessionLocal()
    yield session
    session.close()

@pytest.fixture(scope="module")
def setup_webhook_data(db: Session):
    # Set a known webhook secret in the environment for tests
    os.environ["RAZORPAY_WEBHOOK_SECRET"] = WEBHOOK_SECRET
    from app.core.config import settings
    settings.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET

    tenant_a = db.query(Tenant).filter(Tenant.slug == 'uniex').first()
    if not tenant_a:
        tenant_a = Tenant(company_name='UniEx', slug='uniex')
        db.add(tenant_a)
        db.commit()

    tenant_b = db.query(Tenant).filter(Tenant.slug == 'abc-global').first()
    if not tenant_b:
        tenant_b = Tenant(company_name='ABC Global', slug='abc-global')
        db.add(tenant_b)
        db.commit()

    user_a = db.query(User).filter(User.email == 'customer_a@uniex.com').first()
    if not user_a:
        user_a = User(email='customer_a@uniex.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_a.id, full_name='Cust A', role='customer', is_active=True)
        db.add(user_a)
        db.commit()

    user_b = db.query(User).filter(User.email == 'customer_b@abc.com').first()
    if not user_b:
        user_b = User(email='customer_b@abc.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_b.id, full_name='Cust B', role='customer', is_active=True)
        db.add(user_b)
        db.commit()

    # Shipment for A with razorpay_order_id
    shipment_a = db.query(Shipment).filter(Shipment.booking_number == 'AWB-PAY-A').first()
    if not shipment_a:
        shipment_a = Shipment(
            booking_number='AWB-PAY-A', 
            tenant_id=tenant_a.id, 
            customer_id=user_a.id, 
            status='booked',
            payment_status='pending',
            razorpay_order_id='order_TEST_A',
            sender_name='Sender A',
            sender_phone='1234567890',
            receiver_name='Receiver A',
            receiver_phone='0987654321',
            receiver_address='Address A',
            receiver_country='India',
            actual_weight=1.0
        )
        db.add(shipment_a)
        db.commit()
    else:
        shipment_a.payment_status = 'pending'
        db.commit()
        
    return {
        'tenant_a': tenant_a,
        'tenant_b': tenant_b,
        'user_a': user_a,
        'user_b': user_b,
        'shipment_a': shipment_a
    }

def generate_signature(payload_bytes: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()

def test_webhook_success_tenant_a(setup_webhook_data, db):
    payload = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_VALID123",
                    "order_id": "order_TEST_A",
                    "notes": {
                        "tenant_id": str(setup_webhook_data['tenant_a'].id)
                    }
                }
            }
        }
    }
    payload_bytes = json.dumps(payload).encode("utf-8")
    sig = generate_signature(payload_bytes, WEBHOOK_SECRET)
    
    response = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": sig})
    assert response.status_code == 200
    
    # Verify DB update
    db.refresh(setup_webhook_data['shipment_a'])
    assert setup_webhook_data['shipment_a'].payment_status == 'paid'
    assert setup_webhook_data['shipment_a'].payment_id == 'pay_VALID123'

    # Reset for next tests
    setup_webhook_data['shipment_a'].payment_status = 'pending'
    db.commit()

def test_webhook_wrong_tenant_spoofing(setup_webhook_data, db):
    # Attempting to pay A's order by pretending it belongs to Tenant B
    payload = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_SPOOF123",
                    "order_id": "order_TEST_A",
                    "notes": {
                        "tenant_id": str(setup_webhook_data['tenant_b'].id) # Wrong tenant!
                    }
                }
            }
        }
    }
    payload_bytes = json.dumps(payload).encode("utf-8")
    sig = generate_signature(payload_bytes, WEBHOOK_SECRET)
    
    response = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": sig})
    
    # The webhook endpoint returns 200 OK even if shipment not found (so Razorpay doesn't retry infinitely for mismatched items)
    # But we must verify the DB was NOT updated.
    assert response.status_code == 200
    db.refresh(setup_webhook_data['shipment_a'])
    assert setup_webhook_data['shipment_a'].payment_status == 'pending'

def test_webhook_malformed_signature(setup_webhook_data):
    payload = {"event": "payment.captured", "payload": {}}
    payload_bytes = json.dumps(payload).encode("utf-8")
    
    response = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": "bad_sig"})
    assert response.status_code == 400
    assert "Invalid webhook signature" in response.json()['detail']

def test_webhook_unknown_order(setup_webhook_data):
    payload = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_UNK",
                    "order_id": "order_UNKNOWN",
                    "notes": {
                        "tenant_id": str(setup_webhook_data['tenant_a'].id)
                    }
                }
            }
        }
    }
    payload_bytes = json.dumps(payload).encode("utf-8")
    sig = generate_signature(payload_bytes, WEBHOOK_SECRET)
    
    response = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": sig})
    assert response.status_code == 200 # Handles gracefully
