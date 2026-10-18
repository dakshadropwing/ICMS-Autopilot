"""
Blog post management endpoints.

GET    /api/blog/posts            — Public: list published posts (Redis-cached)
GET    /api/blog/posts/{slug}     — Public: single published post (Redis-cached)
GET    /api/blog/admin/posts      — Admin: list all posts (drafts included)
POST   /api/blog/admin/posts      — Admin: create a post
PATCH  /api/blog/admin/posts/{id} — Admin: update a post
DELETE /api/blog/admin/posts/{id} — Admin: delete a post
"""
import datetime
import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.redis_cache import cache_get, cache_set, cache_delete_prefix
from app.core.config import settings
from app.core.deps import get_db, require_role, get_tenant_id, resolve_tenant_from_request
from app.models.blog import BlogPost
from app.models.user import User

router = APIRouter(prefix="/blog", tags=["blog"])

CACHE_TTL_SECONDS = 300
CACHE_PREFIX = "blog:"


# --- Schemas ---

class BlogPostCreate(BaseModel):
    title: str
    slug: Optional[str] = None  # auto-generated from title if omitted
    excerpt: Optional[str] = None
    content: str
    cover_image_url: Optional[str] = None
    author_name: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[str] = None
    is_published: bool = False


class BlogPostUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    excerpt: Optional[str] = None
    content: Optional[str] = None
    cover_image_url: Optional[str] = None
    author_name: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[str] = None
    is_published: Optional[bool] = None


class BlogPostOut(BaseModel):
    id: int
    slug: str
    title: str
    excerpt: Optional[str] = None
    content: str
    cover_image_url: Optional[str] = None
    author_name: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[str] = None
    is_published: bool
    published_at: Optional[datetime.datetime] = None
    view_count: int
    created_at: datetime.datetime
    updated_at: datetime.datetime
    model_config = {"from_attributes": True}


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "post"


def _unique_slug(db: Session, base_slug: str, tenant_id: Optional[int], exclude_id: Optional[int] = None) -> str:
    """Append -2, -3, ... on collision — mirrors how AWB/coupon-code
    uniqueness clashes are resolved elsewhere in this codebase: reject
    silently truncating, never overwrite an existing post's slug."""
    slug = base_slug
    n = 2
    while True:
        q = db.query(BlogPost).filter(BlogPost.slug == slug)
        if exclude_id is not None:
            q = q.filter(BlogPost.id != exclude_id)
        if not q.first():
            return slug
        slug = f"{base_slug}-{n}"
        n += 1


# --- Public endpoints (cached) ---

@router.get("/posts", response_model=List[BlogPostOut])
def list_posts_public(
    request: Request,
    category: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 50,
    skip: int = 0,
    db: Session = Depends(get_db),
):
    """Public: published posts only, tenant-scoped like coupons' public
    validate endpoint (Origin/Host resolved, falling back to the default
    tenant for the mobile app / direct API)."""
    tenant_id = resolve_tenant_from_request(request, db) or settings.DEFAULT_TENANT_ID
    cache_key = f"{CACHE_PREFIX}posts:t{tenant_id}:c{category or ''}:s{search or ''}:l{limit}:o{skip}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    q = db.query(BlogPost).filter(
        (BlogPost.tenant_id == tenant_id) | (BlogPost.tenant_id == None),  # noqa: E711
        BlogPost.is_published == True,  # noqa: E712
    )
    if category:
        q = q.filter(BlogPost.category == category)
    if search:
        like = f"%{search}%"
        q = q.filter((BlogPost.title.ilike(like)) | (BlogPost.excerpt.ilike(like)))

    posts = q.order_by(BlogPost.published_at.desc().nullslast(), BlogPost.created_at.desc()).offset(skip).limit(limit).all()
    result = [BlogPostOut.model_validate(p).model_dump(mode="json") for p in posts]
    cache_set(cache_key, result, CACHE_TTL_SECONDS)
    return result


@router.get("/posts/{slug}", response_model=BlogPostOut)
def get_post_public(slug: str, request: Request, db: Session = Depends(get_db)):
    """Public: single published post by slug. View count increments on a
    real DB hit only (never on a cache hit), so cached traffic doesn't
    silently stop counting views — it just means views under-count
    slightly during the cache TTL rather than over-counting from retries."""
    tenant_id = resolve_tenant_from_request(request, db) or settings.DEFAULT_TENANT_ID
    cache_key = f"{CACHE_PREFIX}post:t{tenant_id}:{slug}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    post = db.query(BlogPost).filter(
        (BlogPost.tenant_id == tenant_id) | (BlogPost.tenant_id == None),  # noqa: E711
        BlogPost.slug == slug,
        BlogPost.is_published == True,  # noqa: E712
    ).first()
    if not post:
        raise HTTPException(status_code=404, detail="Blog post not found.")

    post.view_count = (post.view_count or 0) + 1
    db.commit()
    db.refresh(post)

    result = BlogPostOut.model_validate(post).model_dump(mode="json")
    cache_set(cache_key, result, CACHE_TTL_SECONDS)
    return result


# --- Admin endpoints ---
_BLOG_ADMIN_ROLES = ("superadmin", "admin", "crm", "marketing")

@router.get("/admin/posts", response_model=List[BlogPostOut])
def list_posts_admin(
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_BLOG_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list every post for the tenant, drafts included."""
    q = db.query(BlogPost).filter((BlogPost.tenant_id == tenant_id) | (BlogPost.tenant_id == None))
    if search:
        like = f"%{search}%"
        q = q.filter((BlogPost.title.ilike(like)) | (BlogPost.slug.ilike(like)))
    return q.order_by(BlogPost.created_at.desc()).all()


@router.post("/admin/posts", response_model=BlogPostOut, status_code=201)
def create_post_admin(
    req: BlogPostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_BLOG_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: create a post (tenant-scoped)."""
    base_slug = _slugify(req.slug or req.title)
    slug = _unique_slug(db, base_slug, tenant_id)

    post = BlogPost(
        tenant_id=tenant_id,
        slug=slug,
        title=req.title,
        excerpt=req.excerpt,
        content=req.content,
        cover_image_url=req.cover_image_url,
        author_name=req.author_name,
        category=req.category,
        tags=req.tags,
        is_published=req.is_published,
        published_at=datetime.datetime.utcnow() if req.is_published else None,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    cache_delete_prefix(CACHE_PREFIX)
    return post


@router.patch("/admin/posts/{post_id}", response_model=BlogPostOut)
def update_post_admin(
    post_id: int,
    req: BlogPostUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_BLOG_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: update a post (tenant-scoped)."""
    post = db.query(BlogPost).filter(
        BlogPost.id == post_id,
        (BlogPost.tenant_id == tenant_id) | (BlogPost.tenant_id == None),
    ).first()
    if not post:
        raise HTTPException(status_code=404, detail="Blog post not found.")

    updates = req.model_dump(exclude_unset=True)

    if "slug" in updates and updates["slug"]:
        updates["slug"] = _unique_slug(db, _slugify(updates["slug"]), tenant_id, exclude_id=post_id)
    elif "title" in updates and not post.slug:
        # Only backfill a slug if one was somehow never set — never silently
        # rewrite an existing, possibly-bookmarked/shared slug just because
        # the title changed.
        updates["slug"] = _unique_slug(db, _slugify(updates["title"]), tenant_id, exclude_id=post_id)

    was_published = post.is_published
    for field, val in updates.items():
        setattr(post, field, val)

    if post.is_published and (not was_published or not post.published_at):
        post.published_at = datetime.datetime.utcnow()

    db.commit()
    db.refresh(post)
    cache_delete_prefix(CACHE_PREFIX)
    return post


@router.delete("/admin/posts/{post_id}", status_code=204)
def delete_post_admin(
    post_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_BLOG_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: delete a post (tenant-scoped)."""
    post = db.query(BlogPost).filter(BlogPost.id == post_id, BlogPost.tenant_id == tenant_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Blog post not found.")

    db.delete(post)
    db.commit()
    cache_delete_prefix(CACHE_PREFIX)
