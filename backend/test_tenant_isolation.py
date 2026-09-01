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
from app.models.cms import CmsPage
from app.core.security import get_password_hash

client = TestClient(app)

@pytest.fixture(scope="module")
def db():
    session = SessionLocal()
    yield session
    session.close()

@pytest.fixture(scope="module")
def setup_data(db: Session):
    # Ensure Tenants exist
    tenant_a = db.query(Tenant).filter(Tenant.slug == 'uniex').first()
    tenant_b = db.query(Tenant).filter(Tenant.slug == 'abc-global').first()
    
    # Create Users
    user_a = db.query(User).filter(User.email == 'admin@uniex.com').first()
    if not user_a:
        user_a = User(email='admin@uniex.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_a.id, full_name='Admin A', role='admin', is_active=True)
        db.add(user_a)
        db.commit()

    user_b = db.query(User).filter(User.email == 'admin@abcglobal.com').first()
    if not user_b:
        user_b = User(email='admin@abcglobal.com', hashed_password=get_password_hash('password123'), tenant_id=tenant_b.id, full_name='Admin B', role='admin', is_active=True)
        db.add(user_b)
        db.commit()
    
    superadmin = db.query(User).filter(User.email == 'superadmin@uniex.com').first()
    if not superadmin:
        superadmin = User(email='superadmin@uniex.com', hashed_password=get_password_hash('password123'), tenant_id=1, full_name='Super Admin', role='superadmin', is_active=True)
        db.add(superadmin)
        db.commit()
    
    # Create Shipment for Tenant A
    shipment_a = db.query(Shipment).filter(Shipment.booking_number == 'AWB-A-001').first()
    if not shipment_a:
        shipment_a = Shipment(booking_number='AWB-A-001', tenant_id=tenant_a.id, customer_id=user_a.id, status='Created', sender_name='A', receiver_name='B', receiver_country='US', actual_weight=1.5)
        db.add(shipment_a)
        db.commit()

    return {
        'tenant_a': tenant_a,
        'tenant_b': tenant_b,
        'user_a': user_a,
        'user_b': user_b,
        'shipment_a': shipment_a
    }

@pytest.fixture
def auth_headers_a(setup_data):
    response = client.post("/api/auth/login", json={"email": "admin@uniex.com", "password": "password123"}, headers={"Host": "uniex.santhoshv.xyz"})
    token = response.json().get("access_token")
    return {"Authorization": f"Bearer {token}"}

@pytest.fixture
def auth_headers_b(setup_data):
    response = client.post("/api/auth/login", json={"email": "admin@abcglobal.com", "password": "password123"}, headers={"Host": "abc.com"})
    token = response.json().get("access_token")
    return {"Authorization": f"Bearer {token}"}

def test_tenant_a_can_access_own_shipment(setup_data, auth_headers_a):
    shipment_id = setup_data['shipment_a'].id
    response = client.get(f"/api/shipments/{shipment_id}", headers=auth_headers_a)
    assert response.status_code == 200
    assert response.json()['booking_number'] == 'AWB-A-001'

def test_tenant_b_cannot_access_tenant_a_shipment(setup_data, auth_headers_b):
    shipment_id = setup_data['shipment_a'].id
    response = client.get(f"/api/shipments/{shipment_id}", headers=auth_headers_b)
    # Should be 404 since the tenant_id filter will hide it from Tenant B
    assert response.status_code in [403, 404]

def test_tenant_b_cannot_spoof_tenant_a_header(setup_data, auth_headers_b):
    shipment_id = setup_data['shipment_a'].id
    headers = auth_headers_b.copy()
    headers["X-Tenant-ID"] = str(setup_data['tenant_a'].id)  # Attempting IDOR spoof
    response = client.get(f"/api/shipments/{shipment_id}", headers=headers)
    assert response.status_code in [403, 404]

def test_cms_public_domain_resolution_a():
    response = client.get("/api/cms/pages/public/home", headers={"Host": "uniex.santhoshv.xyz"})
    assert response.status_code == 200
    assert "UniEx" in response.json()['title']

def test_cms_public_domain_resolution_b():
    response = client.get("/api/cms/pages/public/home", headers={"Host": "abc.com"})
    assert response.status_code == 200
    assert "ABC Homepage" in response.json()['title']

def test_cms_draft_preview(setup_data, auth_headers_b):
    # Edit the hero section for Tenant B as a draft
    # Find Tenant B's home page
    db = SessionLocal()
    page = db.query(CmsPage).filter(CmsPage.tenant_id == setup_data['tenant_b'].id, CmsPage.slug == 'home').first()
    
    # Actually wait, let's just make the page unpublished to test preview
    page.is_published = False
    db.commit()
    
    # 1. Public should 404 (not found / not published)
    resp_pub = client.get("/api/cms/pages/public/home", headers={"Host": "abc.com"})
    assert resp_pub.status_code == 404

    # 2. Preview should 200
    resp_prev = client.get("/api/cms/pages/public/home?preview=true", headers={"Host": "abc.com"})
    assert resp_prev.status_code == 200
    
    # Re-publish
    page.is_published = True
    db.commit()
    db.close()

@pytest.fixture
def auth_headers_superadmin(setup_data):
    response = client.post("/api/auth/login", json={"email": "superadmin@uniex.com", "password": "password123"}, headers={"Host": "uniex.santhoshv.xyz"})
    token = response.json().get("access_token")
    return {"Authorization": f"Bearer {token}"}

def test_superadmin_can_access_any_tenant(setup_data, auth_headers_superadmin):
    shipment_id = setup_data['shipment_a'].id
    headers = auth_headers_superadmin.copy()
    headers["X-Tenant-ID"] = str(setup_data['tenant_a'].id)
    response = client.get(f"/api/shipments/{shipment_id}", headers=headers)
    assert response.status_code == 200
    assert response.json()['booking_number'] == 'AWB-A-001'
