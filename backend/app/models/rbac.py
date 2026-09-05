"""RBAC models: Role, Permission, and their many-to-many association.

These make the previously code-only role names editable at runtime and give
each role a concrete, inspectable set of permission codes. `User.role` (a
string column) links a user to a Role by name — no schema change to `users`
is required, keeping this fully backward compatible.
"""
import datetime

from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, Table, Text,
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
    # System roles are seeded and protected from deletion / rename.
    is_system = Column(Boolean, default=False, nullable=False)
    # Optional tenant scoping for custom roles (null = platform-wide).
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    permissions = relationship(
        "Permission", secondary=role_permissions, back_populates="roles",
    )
