"""
AI Tools for content drafting — backing the Ops Concierge's `cms` intent.

Honest-fallback & XSS-hardened by design:
- Neither tool here ever makes anything live (`is_published=False` / `is_active=False`).
- All HTML/text fields are sanitized against XSS/script injection before storage.
- Blog slug uniqueness is strictly scoped to `(tenant_id, slug)`.
"""
import re
from typing import Any, Dict, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.blog import BlogPost
from app.models.cms import CmsPage, CmsSection
from app.services.content_sanitizer import (
    sanitize_cms_content_dict,
    sanitize_plain_text,
    sanitize_rich_html,
)

# Mirrors CmsSection.section_type's own column comment in app/models/cms.py.
CMS_SECTION_TYPES = ("hero", "features", "testimonials", "cta")


def _slugify(title: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return slug or "untitled"


@tool_registry.register(
    name="draft_blog_post",
    description=(
        "Create a sanitized blog post DRAFT (is_published=False) — never makes it live. "
        "A human must review and publish it from the admin Blog page afterward."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "title": {"type": "string"},
            "content": {"type": "string"},
            "excerpt": {"type": "string"},
            "category": {"type": "string"},
            "author_name": {"type": "string"},
        },
        "required": ["tenant_id", "title", "content"],
    },
    category="cms_agent",
)
def draft_blog_post(
    tenant_id: int,
    title: str,
    content: str,
    excerpt: Optional[str] = None,
    category: Optional[str] = None,
    author_name: Optional[str] = None,
) -> Dict[str, Any]:
    clean_title = sanitize_plain_text(title)
    clean_content = sanitize_rich_html(content)
    if not clean_title:
        return {"success": False, "error": "A valid non-empty blog post title is required."}
    if not clean_content:
        return {"success": False, "error": "Blog post content cannot be empty after HTML sanitization."}

    clean_excerpt = sanitize_plain_text(excerpt)
    clean_category = sanitize_plain_text(category)
    clean_author = sanitize_plain_text(author_name)

    db: Session = SessionLocal()
    try:
        base_slug = _slugify(clean_title)
        suffix = 1
        while True:
            slug = base_slug if suffix == 1 else f"{base_slug}-{suffix}"
            exists = (
                db.query(BlogPost.id)
                .filter(BlogPost.tenant_id == tenant_id, BlogPost.slug == slug)
                .first()
            )
            if exists is None:
                post = BlogPost(
                    tenant_id=tenant_id,
                    slug=slug,
                    title=clean_title,
                    excerpt=clean_excerpt,
                    content=clean_content,
                    author_name=clean_author,
                    category=clean_category,
                    is_published=False,
                )
                db.add(post)
                try:
                    db.commit()
                    db.refresh(post)
                    break
                except IntegrityError:
                    db.rollback()
            suffix += 1

        return {
            "success": True,
            "post_id": post.id,
            "slug": post.slug,
            "title": post.title,
            "is_published": post.is_published,
            "note": "Saved as a draft only — review and publish it from the admin Blog page.",
        }
    finally:
        db.close()


@tool_registry.register(
    name="draft_cms_section",
    description=(
        "Create a sanitized CMS section DRAFT (is_active=False) on an existing page — never makes "
        "it live. A human must review and activate it from the admin CMS page afterward."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "page_slug": {"type": "string", "description": "Slug of an existing CMS page, e.g. 'home', 'about'."},
            "section_type": {"type": "string", "enum": list(CMS_SECTION_TYPES)},
            "content": {"type": "object", "description": "Section content, e.g. {title, subtitle, image_url, items}."},
        },
        "required": ["tenant_id", "page_slug", "section_type", "content"],
    },
    category="cms_agent",
)
def draft_cms_section(tenant_id: int, page_slug: str, section_type: str, content: Dict[str, Any]) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        if section_type not in CMS_SECTION_TYPES:
            return {"success": False, "error": f"'{section_type}' is not a real section type."}

        page = db.query(CmsPage).filter(CmsPage.tenant_id == tenant_id, CmsPage.slug == page_slug).first()
        if not page:
            return {"success": False, "error": f"No CMS page with slug '{page_slug}' found for this tenant."}

        safe_content = sanitize_cms_content_dict(content or {})

        max_sort = (
            db.query(CmsSection)
            .filter(CmsSection.page_id == page.id)
            .order_by(CmsSection.sort_order.desc())
            .first()
        )
        next_sort = (max_sort.sort_order + 1) if max_sort else 0

        section = CmsSection(
            page_id=page.id,
            tenant_id=tenant_id,
            section_type=section_type,
            sort_order=next_sort,
            is_active=False,
            content_json=safe_content,
        )
        db.add(section)
        db.commit()
        db.refresh(section)

        return {
            "success": True,
            "section_id": section.id,
            "page_slug": page_slug,
            "section_type": section.section_type,
            "is_active": section.is_active,
            "note": "Saved as a draft only — review and activate it from the admin CMS page.",
        }
    finally:
        db.close()
