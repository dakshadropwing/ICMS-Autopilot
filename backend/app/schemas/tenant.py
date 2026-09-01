from pydantic import BaseModel
from typing import Optional, List

class TenantDomainBase(BaseModel):
    domain: str
    is_primary: Optional[bool] = False

class TenantDomainCreate(TenantDomainBase):
    pass

class TenantDomainOut(TenantDomainBase):
    id: int
    is_verified: bool
    ssl_status: str

    model_config = {"from_attributes": True}


class TenantBrandingBase(BaseModel):
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = "#000000"
    secondary_color: Optional[str] = "#FFFFFF"
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None

class TenantBrandingUpdate(TenantBrandingBase):
    pass

class TenantBrandingOut(TenantBrandingBase):
    id: int
    tenant_id: int

    model_config = {"from_attributes": True}
