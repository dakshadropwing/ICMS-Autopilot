"""Platform RBAC models: Role, Permission, and their association.

Owned by this service's own database. These describe PLATFORM operator roles
(superadmin, support_agent, billing_admin, …) and the permission codes each
grants. Identity itself still comes from the monolith-issued JWT — a request's
`role` claim is matched against `Role.name` here to resolve permissions.
"""
import datetime

from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, Table,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", Integer, ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
    Column("permission_id", Integer, ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True),
)


class Permission(Base):
    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True)
    category = Column(String, nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    roles = relationship("Role", secondary=role_permissions, back_populates="permissions")


class Role(Base):
    __tablename__ = "roles"
    __table_args__ = (
        UniqueConstraint("name", name="uq_roles_name"),
    )

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    description = Column(String, nullable=True)
    is_system = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    permissions = relationship(
        "Permission", secondary=role_permissions, back_populates="roles",
    )
