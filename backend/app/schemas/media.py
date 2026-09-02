from pydantic import BaseModel
from typing import Optional
from datetime import datetime

class MediaAssetBase(BaseModel):
    category: Optional[str] = None

class MediaAssetCreate(MediaAssetBase):
    pass

class MediaAssetOut(MediaAssetBase):
    id: int
    tenant_id: int
    file_name: str
    original_name: str
    content_type: str
    size_bytes: int
    url: str
    created_at: datetime
    created_by_id: Optional[int]

    model_config = {"from_attributes": True}
