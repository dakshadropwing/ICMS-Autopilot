import os
import sys

# Ensure backend root is in PYTHONPATH
sys.path.insert(0, os.path.abspath('.'))

from app.database import SessionLocal, engine
from app.models.tenant import Tenant, TenantBranding, TenantDomain
from app.models.user import User
from app.models.cms import CmsPage, CmsSection
from app.core.security import get_password_hash

def seed_tenants():
    db = SessionLocal()
    try:
        # Tenant A - UniEx
        tenant_a = db.query(Tenant).filter(Tenant.slug == 'uniex').first()
        if not tenant_a:
            tenant_a = Tenant(
                company_name='UniEx Express',
                slug='uniex',
                email='admin@uniex.com',
                country='India',
                status='active'
            )
            db.add(tenant_a)
            db.commit()
            db.refresh(tenant_a)

            domain_a = TenantDomain(
                tenant_id=tenant_a.id,
                domain='uniex.santhoshv.xyz',
                is_primary=True,
                is_verified=True
            )
            db.add(domain_a)

            branding_a = TenantBranding(
                tenant_id=tenant_a.id,
                primary_color='#2C6E35', 
                secondary_color='#FFFFFF',
                white_label_portal_name='UniEx Express International'
            )
            db.add(branding_a)

            page_a = CmsPage(
                tenant_id=tenant_a.id,
                slug='home',
                title='UniEx Homepage',
                is_published=True
            )
            db.add(page_a)
            db.commit()
            db.refresh(page_a)

            hero_a = CmsSection(
                page_id=page_a.id,
                tenant_id=tenant_a.id,
                section_type='hero',
                sort_order=0,
                content_json={
                    'title': 'Ship Internationally.\\nDirect Verified Rates.',
                    'subtitle': 'Compare live rates from DHL Express, FedEx South WH, UPS Saver, Aramex, and Atlantic Economy.',
                    'image_url': 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&q=85&auto=format&fit=crop'
                }
            )
            db.add(hero_a)

        # Tenant B - ABC Global
        tenant_b = db.query(Tenant).filter(Tenant.slug == 'abc-global').first()
        if not tenant_b:
            tenant_b = Tenant(
                company_name='ABC Global Logistics',
                slug='abc-global',
                email='admin@abcglobal.com',
                country='United States',
                status='active'
            )
            db.add(tenant_b)
            db.commit()
            db.refresh(tenant_b)

            domain_b = TenantDomain(
                tenant_id=tenant_b.id,
                domain='abc.com',
                is_primary=True,
                is_verified=True
            )
            db.add(domain_b)

            branding_b = TenantBranding(
                tenant_id=tenant_b.id,
                primary_color='#FF4500', 
                secondary_color='#000000',
                white_label_portal_name='ABC Logistics Portal'
            )
            db.add(branding_b)

            page_b = CmsPage(
                tenant_id=tenant_b.id,
                slug='home',
                title='ABC Homepage',
                is_published=True
            )
            db.add(page_b)
            db.commit()
            db.refresh(page_b)

            hero_b = CmsSection(
                page_id=page_b.id,
                tenant_id=tenant_b.id,
                section_type='hero',
                sort_order=0,
                content_json={
                    'title': 'Welcome to ABC Global Logistics\\nFastest Shipping in America.',
                    'subtitle': 'We deliver packages with 100% on-time guarantee. Track your shipments easily.',
                    'image_url': 'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=1600&q=85'
                }
            )
            db.add(hero_b)
            
            # Add some distinct services for Tenant B
            services_b = CmsSection(
                page_id=page_b.id,
                tenant_id=tenant_b.id,
                section_type='services',
                sort_order=1,
                content_json={
                    'items': [
                        {
                            'title': 'ABC Priority Air',
                            'description': 'Next day delivery across the USA.',
                            'icon': 'plane',
                            'bg': 'bg-orange-50 border-orange-200'
                        }
                    ]
                }
            )
            db.add(services_b)

        db.commit()
        print('Successfully seeded Tenant A and Tenant B!')
    except Exception as e:
        print('Error:', e)
    finally:
        db.close()

if __name__ == '__main__':
    seed_tenants()
