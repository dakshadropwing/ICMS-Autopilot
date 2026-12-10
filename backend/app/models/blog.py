"""Blog post model — content-marketing articles shown on the public site.

Distinct from the CMS page/section model (app/models/cms.py): CMS sections
are schema-less content blocks for marketing pages (hero, services, FAQ);
blog posts need author/date/category/tag fields a generic content_json blob
doesn't model well, so this is its own table following the Coupon-style
plain-model pattern instead.
"""
import datetime
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, UniqueConstraint
from app.base_class import Base


class BlogPost(Base):
    __tablename__ = "blog_posts"
    __table_args__ = (
        UniqueConstraint("tenant_id", "slug", name="uq_blog_posts_tenant_slug"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # Tenant that owns this post (multi-tenant scoping). Nullable so a post
    # can be shared across tenants if ever needed, mirroring Coupon.tenant_id.
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)

    slug = Column(String, index=True, nullable=False)
    title = Column(String, nullable=False)
    excerpt = Column(String, nullable=True)
    content = Column(Text, nullable=False)
    cover_image_url = Column(String, nullable=True)
    author_name = Column(String, nullable=True)
    category = Column(String, nullable=True, index=True)
    # Comma-separated for simplicity — no tag-browsing UI exists yet to
    # justify a normalized tags table.
    tags = Column(String, nullable=True)

    is_published = Column(Boolean, default=False, nullable=False)
    published_at = Column(DateTime, nullable=True)
    view_count = Column(Integer, default=0, nullable=False)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)
