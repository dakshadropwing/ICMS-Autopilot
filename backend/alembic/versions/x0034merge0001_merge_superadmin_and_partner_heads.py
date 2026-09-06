"""merge upstream superadmin/MFA head with partner-gates & rider-KYC head

Both branches fork from t0030fba0f68:
  * w0033abc00003 -- MFA fields, maintenance state, MFA encryption/backup codes
  * v0032fba0f70  -- partner gates & surcharges, PartnerZoneRule, rider KYC,
                     devices, legal consent

This is an empty merge point: the two branches touch disjoint tables, so
there is nothing to reconcile -- it exists only to give Alembic a single
head so `alembic upgrade head` resolves.

Revision ID: x0034merge0001
Revises: w0033abc00003, v0032fba0f70
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'x0034merge0001'
down_revision = ('w0033abc00003', 'v0032fba0f70')
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
