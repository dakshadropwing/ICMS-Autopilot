from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.core.deps import get_db, require_role, get_tenant_id, resolve_tenant_from_request
from app.models.cms import CmsPage, CmsSection
from app.models.user import User
from app.schemas.cms import (
    CmsPageCreate, CmsPageUpdate, CmsPageOut,
    CmsSectionCreate, CmsSectionUpdate, CmsSectionOut
)
from fastapi import Request

router = APIRouter(prefix="/cms", tags=["CMS"])


@router.get("/pages/public", response_model=List[CmsPageOut])
def get_public_pages(request: Request, db: Session = Depends(get_db)):
    """Fetch published pages for the current tenant based on domain."""
    tenant_id = resolve_tenant_from_request(request, db) or 1
    return db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.is_published == True).all()


DEFAULT_CMS_PAGES = {
    "home": ("UniEx Homepage", "Compare live shipping rates, book international couriers, and track parcels worldwide with UniEx Logistics."),
    "about": ("About Us", "Learn about UniEx Logistics and our global courier delivery network."),
    "contact": ("Contact Us", "Get in touch with UniEx Logistics customer support."),
    "services": ("Our Services", "Explore international express, cargo, student express, and medicine courier services."),
    "privacy-policy": ("Privacy Policy", "This Privacy Policy describes how UniEx Logistics collects, uses, and protects your personal information."),
    "terms-of-service": ("Terms of Service", "By using UniEx Logistics international courier and logistics services, you agree to these Terms of Service."),
}
DEFAULT_LEGAL_PAGES = DEFAULT_CMS_PAGES

DEFAULT_CMS_SECTIONS = {
    "home": [
        {
            "section_type": "hero",
            "sort_order": 0,
            "content_json": {
                "title": "Ship Internationally.\nDirect Verified Rates.",
                "subtitle": "Compare live rates from DHL Express, FedEx South WH, UPS Saver, Aramex, and Atlantic Economy.",
                "image_url": "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&q=85&auto=format&fit=crop"
            }
        }
    ]
}


@router.get("/pages/public/{slug}", response_model=CmsPageOut)
def get_public_page_by_slug(slug: str, request: Request, preview: bool = False, db: Session = Depends(get_db)):
    """Fetch a specific page by slug for the current tenant (BE10). Auto-seeds default pages if not found."""
    tenant_id = resolve_tenant_from_request(request, db) or 1
    query = db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == slug)
    
    if not preview:
        query = query.filter(CmsPage.is_published == True)
        
    page = query.first()
    if not page and slug in DEFAULT_CMS_PAGES:
        title, summary = DEFAULT_CMS_PAGES[slug]
        page = CmsPage(
            tenant_id=tenant_id,
            slug=slug,
            title=title,
            meta_description=summary,
            is_published=True,
        )
        db.add(page)
        db.commit()
        db.refresh(page)

        if slug in DEFAULT_CMS_SECTIONS:
            for s_data in DEFAULT_CMS_SECTIONS[slug]:
                sec = CmsSection(
                    page_id=page.id,
                    tenant_id=tenant_id,
                    section_type=s_data["section_type"],
                    sort_order=s_data["sort_order"],
                    content_json=s_data["content_json"]
                )
                db.add(sec)
            db.commit()
            db.refresh(page)

    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    return page


_CMS_ADMIN_ROLES = ("admin", "superadmin", "crm", "marketing")


def _seed_default_pages(db: Session, tenant_id: int) -> None:
    """Create any missing default pages (and sections) for the tenant."""
    existing_slugs = {
        row[0] for row in db.query(CmsPage.slug).filter(CmsPage.tenant_id == tenant_id).all()
    }
    seeded = False
    for slug, (title, meta_description) in DEFAULT_CMS_PAGES.items():
        if slug in existing_slugs:
            continue
        page = CmsPage(
            tenant_id=tenant_id,
            slug=slug,
            title=title,
            meta_description=meta_description,
            is_published=False,
        )
        db.add(page)
        db.flush()
        if slug in DEFAULT_CMS_SECTIONS:
            for s_data in DEFAULT_CMS_SECTIONS[slug]:
                db.add(CmsSection(
                    page_id=page.id,
                    tenant_id=tenant_id,
                    section_type=s_data["section_type"],
                    sort_order=s_data["sort_order"],
                    content_json=s_data["content_json"],
                ))
        seeded = True
    if seeded:
        db.commit()


@router.get("/pages", response_model=List[CmsPageOut])
def get_pages(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: List all pages for the tenant. Auto-seeds defaults on first visit."""
    _seed_default_pages(db, tenant_id)
    return db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id).all()


@router.get("/pages/by-slug/{slug}", response_model=CmsPageOut)
def get_page_by_slug_admin(
    slug: str,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Get a single page by slug (draft or live). Seeds defaults if the page is missing."""
    _seed_default_pages(db, tenant_id)
    page = db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == slug).first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    return page


@router.post("/pages", response_model=CmsPageOut, status_code=status.HTTP_201_CREATED)
def create_page(
    payload: CmsPageCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Create a new CMS page."""
    existing = db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == payload.slug).first()
    if existing:
        raise HTTPException(status_code=400, detail="Page with this slug already exists.")

    page = CmsPage(
        tenant_id=tenant_id,
        **payload.model_dump()
    )
    db.add(page)
    db.commit()
    db.refresh(page)
    return page


@router.patch("/pages/{page_id}", response_model=CmsPageOut)
def update_page(
    page_id: int,
    payload: CmsPageUpdate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Update a CMS page."""
    page = db.query(CmsPage).filter(CmsPage.id == page_id, CmsPage.tenant_id == tenant_id).first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(page, k, v)

    db.commit()
    db.refresh(page)
    return page


@router.delete("/pages/{page_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_page(
    page_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Delete a CMS page and its sections."""
    page = db.query(CmsPage).filter(CmsPage.id == page_id, CmsPage.tenant_id == tenant_id).first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    
    db.delete(page)
    db.commit()


@router.post("/pages/{page_id}/sections", response_model=CmsSectionOut, status_code=status.HTTP_201_CREATED)
def add_section(
    page_id: int,
    payload: CmsSectionCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Add a section to a page."""
    page = db.query(CmsPage).filter(CmsPage.id == page_id, CmsPage.tenant_id == tenant_id).first()
    if not page:
        raise HTTPException(status_code=404, detail="Page not found")

    section = CmsSection(
        page_id=page_id,
        tenant_id=tenant_id,
        **payload.model_dump()
    )
    db.add(section)
    db.commit()
    db.refresh(section)
    return section


@router.patch("/sections/{section_id}", response_model=CmsSectionOut)
def update_section(
    section_id: int,
    payload: CmsSectionUpdate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Update a section."""
    section = db.query(CmsSection).filter(CmsSection.id == section_id, CmsSection.tenant_id == tenant_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(section, k, v)

    db.commit()
    db.refresh(section)
    return section


@router.delete("/sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_section(
    section_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*_CMS_ADMIN_ROLES))
):
    """Admin: Delete a section."""
    section = db.query(CmsSection).filter(CmsSection.id == section_id, CmsSection.tenant_id == tenant_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    db.delete(section)
    db.commit()
