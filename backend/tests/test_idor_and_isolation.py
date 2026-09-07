import os
import sys
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.abspath('.'))

from app.main import app
from app.database import SessionLocal
from app.models.tenant import Tenant
from app.models.user import User
from app.models.shipment import Shipment
from app.models.wallet import WalletTransaction
from app.models.crm import CRMLead
from app.core.security import get_password_hash

client = TestClient(app)

@pytest.fixture(scope="module")
def db():
    session = SessionLocal()
    yield session
    session.close()

@pytest.fixture(scope="module")
def setup_idor_data(db: Session):
    tenant_a = db.query(Tenant).filter(Tenant.slug == 'uniex').first()
    if not tenant_a:
        tenant_a = Tenant(company_name='UniEx', slug='uniex')
        db.add(tenant_a)
        
    tenant_b = db.query(Tenant).filter(Tenant.slug == 'abc-global').first()
    if not tenant_b:
        tenant_b = Tenant(company_name='ABC Global', slug='abc-global')
        db.add(tenant_b)

    db.flush()

    from app.models.tenant import TenantDomain
    td_a = db.query(TenantDomain).filter(TenantDomain.domain == 'uniex.santhoshv.xyz').first()
    if not td_a:
        db.add(TenantDomain(tenant_id=tenant_a.id, domain='uniex.santhoshv.xyz', is_primary=True))

    td_b = db.query(TenantDomain).filter(TenantDomain.domain == 'abc.com').first()
    if not td_b:
        db.add(TenantDomain(tenant_id=tenant_b.id, domain='abc.com', is_primary=True))

    user_a = db.query(User).filter(User.email == 'admin@uniex.com').first()
    if not user_a:
        user_a = User(email='admin@uniex.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_a.id, full_name='Admin A', role='admin', is_active=True)
        db.add(user_a)
        
    user_b = db.query(User).filter(User.email == 'admin@abcglobal.com').first()
    if not user_b:
        user_b = User(email='admin@abcglobal.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_b.id, full_name='Admin B', role='admin', is_active=True)
        db.add(user_b)
    
    db.commit()
    db.refresh(user_a)
    db.refresh(user_b)

    # Create distinct shipments
    shipment_a = db.query(Shipment).filter(Shipment.booking_number == 'AWB-IDOR-A').first()
    if not shipment_a:
        shipment_a = Shipment(booking_number='AWB-IDOR-A', tenant_id=tenant_a.id, customer_id=user_a.id, status='booked', sender_name='S A', sender_phone='1', receiver_name='R A', receiver_phone='1', receiver_address='A', receiver_country='IN', actual_weight=1.0)
        db.add(shipment_a)
        
    shipment_b = db.query(Shipment).filter(Shipment.booking_number == 'AWB-IDOR-B').first()
    if not shipment_b:
        shipment_b = Shipment(booking_number='AWB-IDOR-B', tenant_id=tenant_b.id, customer_id=user_b.id, status='booked', sender_name='S B', sender_phone='2', receiver_name='R B', receiver_phone='2', receiver_address='B', receiver_country='IN', actual_weight=1.0)
        db.add(shipment_b)

    # Create distinct leads (CRM)
    lead_a = db.query(CRMLead).filter(CRMLead.email == 'leada@idor.com').first()
    if not lead_a:
        lead_a = CRMLead(full_name='Lead A', email='leada@idor.com', phone='111', tenant_id=tenant_a.id)
        db.add(lead_a)

    lead_b = db.query(CRMLead).filter(CRMLead.email == 'leadb@idor.com').first()
    if not lead_b:
        lead_b = CRMLead(full_name='Lead B', email='leadb@idor.com', phone='222', tenant_id=tenant_b.id)
        db.add(lead_b)

    db.commit()
    db.refresh(shipment_a)
    db.refresh(shipment_b)
    db.refresh(lead_a)
    db.refresh(lead_b)
    
    return {
        'tenant_a': tenant_a,
        'tenant_b': tenant_b,
        'user_a': user_a,
        'user_b': user_b,
        'shipment_a': shipment_a,
        'shipment_b': shipment_b,
        'lead_a': lead_a,
        'lead_b': lead_b
    }

@pytest.fixture
def auth_headers_a():
    response = client.post("/api/auth/login", json={"email": "admin@uniex.com", "password": "password123"}, headers={"Host": "uniex.santhoshv.xyz"})
    return {"Authorization": f"Bearer {response.json().get('access_token')}", "Host": "uniex.santhoshv.xyz"}

@pytest.fixture
def auth_headers_b():
    response = client.post("/api/auth/login", json={"email": "admin@abcglobal.com", "password": "password123"}, headers={"Host": "abc.com"})
    return {"Authorization": f"Bearer {response.json().get('access_token')}", "Host": "abc.com"}

def test_idor_shipment_read(setup_idor_data, auth_headers_a, auth_headers_b):
    # Tenant A can read A
    r = client.get(f"/api/shipments/{setup_idor_data['shipment_a'].id}", headers=auth_headers_a)
    assert r.status_code == 200
    
    # Tenant A CANNOT read B
    r = client.get(f"/api/shipments/{setup_idor_data['shipment_b'].id}", headers=auth_headers_a)
    assert r.status_code in [403, 404] # 404 is preferred to not leak existence

def test_idor_shipment_update(setup_idor_data, auth_headers_a):
    # Tenant A attempts to update Tenant B's shipment
    r = client.patch(f"/api/admin/shipments/{setup_idor_data['shipment_b'].id}/status", json={"status": "delivered"}, headers=auth_headers_a)
    assert r.status_code in [403, 404]

def test_idor_crm_lead_read(setup_idor_data, auth_headers_b):
    # Tenant B tries to read Tenant A's lead
    r = client.get(f"/api/crm/leads/{setup_idor_data['lead_a'].id}", headers=auth_headers_b)
    assert r.status_code in [403, 404]

def test_idor_wallet_spoof(setup_idor_data, auth_headers_b):
    # Tenant B tries to fetch wallet history for Tenant A's user ID
    r = client.get(f"/api/wallet/history?user_id={setup_idor_data['user_a'].id}", headers=auth_headers_b)
    # The API might ignore the query param and use current_user, or return 403
    # We verify it doesn't leak Tenant A's data
    if r.status_code == 200:
        data = r.json()
        assert not any(tx['user_id'] == setup_idor_data['user_a'].id for tx in data)
    else:
        assert r.status_code in [403, 404, 400]

def test_tenant_resolution_unknown_domain():
    # Public tracking should fail cleanly for unknown domain
    r = client.get("/api/tracking/AWB-IDOR-A", headers={"Host": "malicious-unknown-domain.com"})
    assert r.status_code == 404

def test_tenant_resolution_mismatched_jwt(setup_idor_data, auth_headers_b):
    # User B (from abc.com) tries to hit uniex.santhoshv.xyz
    headers = auth_headers_b.copy()
    headers["Host"] = "uniex.santhoshv.xyz"
    r = client.get("/api/users/me", headers=headers)
    # The user should either be rejected due to tenant mismatch, or the server derives tenant exclusively from the JWT.
    # If the server trusts the JWT, it resolves to Tenant B, which is safe, but we must verify it doesn't give them Tenant A context.
    assert r.status_code in [200, 403]
    if r.status_code == 200:
        assert r.json()['email'] == 'admin@abcglobal.com'
