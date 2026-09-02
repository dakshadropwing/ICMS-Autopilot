import os
import sys

# Add backend dir to path so we can import app
sys.path.append(os.path.abspath('backend'))

from sqlalchemy.orm import Session
from backend.app.db.session import SessionLocal
from backend.app.models.tenant import Tenant, TenantBranding, TenantDomain
from backend.app.models.user import User
from backend.app.models.cms import CmsPage, CmsSection
from backend.app.core.security import get_password_hash

def seed_client_b():
    db = SessionLocal()
    try:
        # Check if exists
        if db.query(Tenant).filter(Tenant.slug == "abc-global").first():
            print("Client B already exists.")
            return

        # 1. Create Tenant
        tenant = Tenant(
            company_name="ABC Global Logistics",
            slug="abc-global",
            email="admin@abcglobal.com",
            country="United States",
            status="active"
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        # 2. Create Domain
        domain = TenantDomain(
            tenant_id=tenant.id,
            domain="abc.com",
            is_primary=True,
            is_verified=True
        )
        db.add(domain)

        # 3. Create Branding
        branding = TenantBranding(
            tenant_id=tenant.id,
            primary_color="#FF4500", # Orange
            secondary_color="#000000",
            white_label_portal_name="ABC Logistics Portal"
        )
        db.add(branding)

        # 4. Create Admin User
        admin = User(
            tenant_id=tenant.id,
            email="admin@abcglobal.com",
            hashed_password=get_password_hash("password123"),
            full_name="ABC Admin",
            role="admin",
            is_active=True
        )
        db.add(admin)

        # 5. Create CMS Page
        page = CmsPage(
            tenant_id=tenant.id,
            slug="home",
            title="ABC Homepage",
            is_published=True
        )
        db.add(page)
        db.commit()
        db.refresh(page)

        # 6. Add CMS Sections
        hero_section = CmsSection(
            page_id=page.id,
            tenant_id=tenant.id,
            section_type="hero",
            sort_order=0,
            content_json={
                "title": "Welcome to ABC Global Logistics\nFastest Shipping in America.",
                "subtitle": "We deliver packages with 100% on-time guarantee. Track your shipments easily.",
                "cta_text": "Track Now",
                "cta_link": "#track",
                "image_url": "https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=1600&q=85"
            }
        )
        db.add(hero_section)

        services_section = CmsSection(
            page_id=page.id,
            tenant_id=tenant.id,
            section_type="services",
            sort_order=1,
            content_json={
                "items": [
                    {
                        "title": "ABC Priority Air",
                        "description": "Next day delivery across the USA.",
                        "icon": "plane",
                        "bg": "bg-orange-50 border-orange-200"
                    }
                ]
            }
        )
        db.add(services_section)
        
        db.commit()
        print(f"Successfully created ABC Global Logistics with tenant_id: {tenant.id}")

    finally:
        db.close()

if __name__ == "__main__":
    seed_client_b()
