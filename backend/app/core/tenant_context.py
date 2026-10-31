"""PostgreSQL Row-Level Security (RLS) tenant session context manager.

Sets transaction-scoped session configuration variables:
  - `app.current_tenant_id` : Active integer tenant ID for row-level isolation
  - `app.is_superadmin`     : 'on' or 'off'
  - `app.bypass_rls`        : 'on' or 'off' (for migrations or system jobs)
"""
import logging
from typing import Optional
from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger("icms.rls")


def set_db_tenant_context(
    db: Session,
    tenant_id: Optional[int] = None,
    is_superadmin: bool = False,
    bypass: bool = False,
) -> None:
    """Set transaction-local PostgreSQL settings for Row-Level Security.

    No-op on non-PostgreSQL engines (e.g. SQLite during local test fixtures).
    """
    bind = db.get_bind() if hasattr(db, "get_bind") else None
    if not bind or bind.dialect.name != "postgresql":
        return

    try:
        if bypass:
            db.execute(text("SET LOCAL app.bypass_rls = 'on'"))
        elif is_superadmin:
            db.execute(text("SET LOCAL app.is_superadmin = 'on'"))
            db.execute(text("SET LOCAL app.bypass_rls = 'off'"))
            if tenant_id:
                db.execute(text(f"SET LOCAL app.current_tenant_id = '{int(tenant_id)}'"))
            else:
                db.execute(text("SET LOCAL app.current_tenant_id = ''"))
        elif tenant_id:
            db.execute(text(f"SET LOCAL app.current_tenant_id = '{int(tenant_id)}'"))
            db.execute(text("SET LOCAL app.is_superadmin = 'off'"))
            db.execute(text("SET LOCAL app.bypass_rls = 'off'"))
        else:
            db.execute(text("SET LOCAL app.current_tenant_id = ''"))
            db.execute(text("SET LOCAL app.is_superadmin = 'off'"))
            db.execute(text("SET LOCAL app.bypass_rls = 'off'"))
    except Exception as exc:
        logger.debug("Failed setting RLS session variables: %s", exc)
