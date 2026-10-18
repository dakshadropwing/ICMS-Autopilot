from pydantic import BaseModel
from typing import Optional

class PackageCategoryBase(BaseModel):
    code: str
    label: str
    description: Optional[str] = None
    is_med: bool = False
    is_elec: bool = False
    is_active: bool = True

class PackageCategoryCreate(PackageCategoryBase):
    pass

class PackageCategoryUpdate(BaseModel):
    code: Optional[str] = None
    label: Optional[str] = None
    description: Optional[str] = None
    is_med: Optional[bool] = None
    is_elec: Optional[bool] = None
    is_active: Optional[bool] = None

class PackageCategoryOut(PackageCategoryBase):
    id: int
    tenant_id: Optional[int] = None

    class Config:
        from_attributes = True
