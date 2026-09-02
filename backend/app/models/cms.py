import datetime
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from app.base_class import Base

class CmsPage(Base):
    """Represents a CMS-driven page like Home, About, Pricing."""
    __tablename__ = "cms_pages"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    slug = Column(String, nullable=False, index=True) # e.g. "home", "about"
    title = Column(String, nullable=False)
    meta_description = Column(Text, nullable=True)
    is_published = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    sections = relationship("CmsSection", back_populates="page", cascade="all, delete-orphan", order_by="CmsSection.sort_order")
    tenant = relationship("Tenant")


class CmsSection(Base):
    """Represents a section of a page (e.g. Hero, Features, CTA)."""
    __tablename__ = "cms_sections"

    id = Column(Integer, primary_key=True, index=True)
    page_id = Column(Integer, ForeignKey("cms_pages.id"), nullable=False, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    section_type = Column(String, nullable=False) # e.g. "hero", "features", "testimonials", "cta"
    sort_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    
    # Store schema-less properties for the section.
    # E.g. {"title": "Welcome", "subtitle": "Best Courier", "image_url": "...", "items": [{"title": "Fast", "icon": "truck"}]}
    content_json = Column(JSON, default=dict)
    
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    page = relationship("CmsPage", back_populates="sections")
