"""merge rate-quote-revert and hubs heads

Revision ID: 7db4423889fb
Revises: x0049_drop_rate_quotes, x0050_hubs
Create Date: 2026-09-21 20:23:07.883323

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7db4423889fb'
down_revision: Union[str, Sequence[str], None] = ('x0049_drop_rate_quotes', 'x0050_hubs')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
