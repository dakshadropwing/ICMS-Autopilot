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
    tenant_id = resolve_tenant_from_request(request, db)
    return db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.is_published == True).all()


DEFAULT_LEGAL_PAGES = {
    "privacy-policy": ("Privacy Policy", "This Privacy Policy describes how UniEx Logistics collects, uses, and protects your personal information."),
    "terms-of-service": ("Terms of Service", "By using UniEx Logistics international courier and logistics services, you agree to these Terms of Service."),
}


@router.get("/pages/public/{slug}", response_model=CmsPageOut)
def get_public_page_by_slug(slug: str, request: Request, preview: bool = False, db: Session = Depends(get_db)):
    """Fetch a specific page by slug for the current tenant (BE10). Auto-seeds privacy-policy and terms-of-service."""
    tenant_id = resolve_tenant_from_request(request, db) or 1
    query = db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == slug)
    
    if not preview:
        query = query.filter(CmsPage.is_published == True)
        
    page = query.first()
    if not page and slug in DEFAULT_LEGAL_PAGES:
        title, summary = DEFAULT_LEGAL_PAGES[slug]
        page = CmsPage(
            tenant_id=tenant_id,
            slug=slug,
            title=title,
            is_published=True,
        )
        db.add(page)
        db.commit()
        db.refresh(page)

    if not page:
        raise HTTPException(status_code=404, detail="Page not found")
    return page


@router.get("/pages", response_model=List[CmsPageOut])
def get_pages(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """Admin: List all pages for the tenant."""
    return db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id).all()


@router.post("/pages", response_model=CmsPageOut, status_code=status.HTTP_201_CREATED)
def create_page(
    payload: CmsPageCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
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
    current_user: User = Depends(require_role("admin", "superadmin"))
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
    current_user: User = Depends(require_role("admin", "superadmin"))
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
    current_user: User = Depends(require_role("admin", "superadmin"))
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
    current_user: User = Depends(require_role("admin", "superadmin"))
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
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """Admin: Delete a section."""
    section = db.query(CmsSection).filter(CmsSection.id == section_id, CmsSection.tenant_id == tenant_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    db.delete(section)
    db.commit()
