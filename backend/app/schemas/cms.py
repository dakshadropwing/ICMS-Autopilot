from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import datetime

class CmsSectionBase(BaseModel):
    section_type: str
    sort_order: Optional[int] = 0
    is_active: Optional[bool] = True
    content_json: Optional[Dict[str, Any]] = {}

class CmsSectionCreate(CmsSectionBase):
    pass

class CmsSectionUpdate(CmsSectionBase):
    section_type: Optional[str] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None
    content_json: Optional[Dict[str, Any]] = None

class CmsSectionOut(CmsSectionBase):
    id: int
    page_id: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

class CmsPageBase(BaseModel):
    slug: str
    title: str
    meta_description: Optional[str] = None
    is_published: Optional[bool] = False

class CmsPageCreate(CmsPageBase):
    pass

class CmsPageUpdate(CmsPageBase):
    slug: Optional[str] = None
    title: Optional[str] = None

class CmsPageOut(CmsPageBase):
    id: int
    tenant_id: int
    created_at: datetime
    updated_at: datetime
    sections: List[CmsSectionOut] = []

    model_config = {"from_attributes": True}
