"""Pydantic schemas for the RBAC management API."""
from typing import List, Optional

from pydantic import BaseModel, Field


class PermissionOut(BaseModel):
    id: int
    code: str
    description: Optional[str] = None
    category: Optional[str] = None

    class Config:
        from_attributes = True


class RoleOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_system: bool
    tenant_id: Optional[int] = None
    permissions: List[str] = Field(default_factory=list)

    class Config:
        from_attributes = True


class RoleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=50)
    description: Optional[str] = None
    permissions: List[str] = Field(default_factory=list)


class RoleUpdate(BaseModel):
    description: Optional[str] = None
    permissions: Optional[List[str]] = None


class AssignRoleRequest(BaseModel):
    user_id: int
    role: str
