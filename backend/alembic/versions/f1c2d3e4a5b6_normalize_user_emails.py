"""normalize_user_emails

Lowercase/trim every stored user email.

`login_user()` looks up `email.lower().strip()` while registration previously
stored the address verbatim, so any account created with capitals could never
be logged into. Registration now normalises on write; this backfills the rows
that were created before that fix.

Revision ID: f1c2d3e4a5b6
Revises: efa5777588b9
Create Date: 2026-08-28

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f1c2d3e4a5b6'
down_revision: Union[str, Sequence[str], None] = 'efa5777588b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()

    # Offline (--sql) mode cannot run the collision query; emit only the
    # UPDATE. The check runs when applied online against a real database.
    if op.get_context().as_sql:
        conn.execute(sa.text(
            "UPDATE users SET email = LOWER(TRIM(email)) "
            "WHERE email <> LOWER(TRIM(email))"
        ))
        return

    # Refuse to run if normalising would merge two distinct accounts into one
    # unique-constraint slot. Better to stop and let a human decide which
    # account survives than to fail halfway through with a constraint error.
    collisions = conn.execute(sa.text(
        "SELECT LOWER(TRIM(email)) AS norm, COUNT(*) AS n "
        "FROM users GROUP BY LOWER(TRIM(email)) HAVING COUNT(*) > 1"
    )).fetchall()

    if collisions:
        detail = ", ".join(f"{r.norm} (x{r.n})" for r in collisions)
        raise RuntimeError(
            "Cannot normalise user emails - these addresses would collide: "
            f"{detail}. Resolve the duplicate accounts manually, then re-run."
        )

    conn.execute(sa.text(
        "UPDATE users SET email = LOWER(TRIM(email)) WHERE email <> LOWER(TRIM(email))"
    ))


def downgrade() -> None:
    # Original casing was not retained, so this cannot be reversed.
    pass
