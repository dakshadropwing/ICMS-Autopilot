"""add delivery partner rate card tables and pickup payout config

Revision ID: s0029fba0f67
Revises: r0028fba0f66
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 's0029fba0f67'
down_revision = 'r0028fba0f66'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        # Create tables using SQLAlchemy op
        op.create_table(
            "delivery_partners",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("code", sa.String(50), unique=True, nullable=False),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
            sa.Column("pricing_mode", sa.String(20), server_default="RATE_CARD", nullable=False),
            sa.Column("derived_multiplier", sa.Float(), server_default="1.0", nullable=False),
            sa.Column("derived_reference", sa.String(50), server_default="DHL", nullable=False),
            sa.Column("fuel_percentage", sa.Float(), server_default="0.0", nullable=False),
            sa.Column("gst_percentage", sa.Float(), nullable=True),
            sa.Column("awb_fee", sa.Float(), server_default="0.0", nullable=False),
            sa.Column("covid_surcharge", sa.Float(), server_default="0.0", nullable=False),
            sa.Column("margin_percentage", sa.Float(), nullable=True),
            sa.Column("margin_flat_inr", sa.Float(), nullable=True),
            sa.Column("margin_per_kg_inr", sa.Float(), nullable=True),
            sa.Column("min_chargeable_weight_kg", sa.Float(), nullable=True),
            sa.Column("estimated_days", sa.String(60), server_default="3-6 Business Days", nullable=False),
            sa.Column("default_service", sa.String(60), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            if_not_exists=True,
        )
        op.create_index("ix_delivery_partners_code", "delivery_partners", ["code"], if_not_exists=True)

        op.create_table(
            "partner_zones",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("partner_code", sa.String(50), nullable=False),
            sa.Column("match_type", sa.String(20), server_default="COUNTRY", nullable=False),
            sa.Column("match_value", sa.String(120), nullable=False),
            sa.Column("country", sa.String(120), nullable=True),
            sa.Column("zone", sa.String(30), nullable=False),
            sa.Column("service", sa.String(60), nullable=True),
            sa.Column("source", sa.String(120), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            if_not_exists=True,
        )
        op.create_index("ix_partner_zones_partner_code", "partner_zones", ["partner_code"], if_not_exists=True)
        op.create_index("ix_partner_zones_match_value", "partner_zones", ["match_value"], if_not_exists=True)
        op.create_index("ix_partner_zone_lookup", "partner_zones", ["partner_code", "match_type", "match_value"], if_not_exists=True)

        op.create_table(
            "partner_rate_slabs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("partner_code", sa.String(50), nullable=False),
            sa.Column("service", sa.String(60), server_default="", nullable=False),
            sa.Column("category", sa.String(20), server_default="PARCEL", nullable=False),
            sa.Column("zone", sa.String(30), nullable=False),
            sa.Column("upto_weight_kg", sa.Float(), nullable=False),
            sa.Column("rate", sa.Float(), nullable=False),
            sa.Column("rate_basis", sa.String(20), server_default="FLAT", nullable=False),
            sa.Column("source", sa.String(120), nullable=True),
            sa.Column("effective_from", sa.DateTime(), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.text("1"), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("partner_code", "service", "category", "zone", "upto_weight_kg", name="uq_partner_rate_slab"),
            if_not_exists=True,
        )
        op.create_index("ix_partner_rate_slabs_partner_code", "partner_rate_slabs", ["partner_code"], if_not_exists=True)
        op.create_index("ix_partner_slab_lookup", "partner_rate_slabs", ["partner_code", "zone", "category"], if_not_exists=True)

        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("pricing_configs")]
        with op.batch_alter_table("pricing_configs") as batch_op:
            if "pickup_payout_min_inr" not in columns:
                batch_op.add_column(sa.Column("pickup_payout_min_inr", sa.Float(), server_default="50.0", nullable=False))
            if "pickup_payout_per_kg_inr" not in columns:
                batch_op.add_column(sa.Column("pickup_payout_per_kg_inr", sa.Float(), server_default="10.0", nullable=False))
            if "pickup_payout_pct" not in columns:
                batch_op.add_column(sa.Column("pickup_payout_pct", sa.Float(), server_default="2.0", nullable=False))
    else:
        op.execute(
            """
            CREATE TABLE IF NOT EXISTS delivery_partners (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                name VARCHAR(120) NOT NULL,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                pricing_mode VARCHAR(20) NOT NULL DEFAULT 'RATE_CARD',
                derived_multiplier FLOAT NOT NULL DEFAULT 1.0,
                derived_reference VARCHAR(50) NOT NULL DEFAULT 'DHL',
                fuel_percentage FLOAT NOT NULL DEFAULT 0.0,
                gst_percentage FLOAT,
                awb_fee FLOAT NOT NULL DEFAULT 0.0,
                covid_surcharge FLOAT NOT NULL DEFAULT 0.0,
                margin_percentage FLOAT,
                margin_flat_inr FLOAT,
                margin_per_kg_inr FLOAT,
                min_chargeable_weight_kg FLOAT,
                estimated_days VARCHAR(60) NOT NULL DEFAULT '3-6 Business Days',
                default_service VARCHAR(60),
                created_at TIMESTAMP WITHOUT TIME ZONE,
                updated_at TIMESTAMP WITHOUT TIME ZONE
            );
            CREATE INDEX IF NOT EXISTS ix_delivery_partners_code ON delivery_partners (code);

            CREATE TABLE IF NOT EXISTS partner_zones (
                id SERIAL PRIMARY KEY,
                partner_code VARCHAR(50) NOT NULL,
                match_type VARCHAR(20) NOT NULL DEFAULT 'COUNTRY',
                match_value VARCHAR(120) NOT NULL,
                country VARCHAR(120),
                zone VARCHAR(30) NOT NULL,
                service VARCHAR(60),
                source VARCHAR(120),
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP WITHOUT TIME ZONE,
                updated_at TIMESTAMP WITHOUT TIME ZONE
            );
            CREATE INDEX IF NOT EXISTS ix_partner_zones_partner_code ON partner_zones (partner_code);
            CREATE INDEX IF NOT EXISTS ix_partner_zones_match_value ON partner_zones (match_value);
            CREATE INDEX IF NOT EXISTS ix_partner_zone_lookup ON partner_zones (partner_code, match_type, match_value);

            CREATE TABLE IF NOT EXISTS partner_rate_slabs (
                id SERIAL PRIMARY KEY,
                partner_code VARCHAR(50) NOT NULL,
                service VARCHAR(60) NOT NULL DEFAULT '',
                category VARCHAR(20) NOT NULL DEFAULT 'PARCEL',
                zone VARCHAR(30) NOT NULL,
                upto_weight_kg FLOAT NOT NULL,
                rate FLOAT NOT NULL,
                rate_basis VARCHAR(20) NOT NULL DEFAULT 'FLAT',
                source VARCHAR(120),
                effective_from TIMESTAMP WITHOUT TIME ZONE,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP WITHOUT TIME ZONE,
                updated_at TIMESTAMP WITHOUT TIME ZONE,
                CONSTRAINT uq_partner_rate_slab UNIQUE (partner_code, service, category, zone, upto_weight_kg)
            );
            CREATE INDEX IF NOT EXISTS ix_partner_rate_slabs_partner_code ON partner_rate_slabs (partner_code);
            CREATE INDEX IF NOT EXISTS ix_partner_slab_lookup ON partner_rate_slabs (partner_code, zone, category);

            ALTER TABLE pricing_configs ADD COLUMN IF NOT EXISTS pickup_payout_min_inr FLOAT NOT NULL DEFAULT 50.0;
            ALTER TABLE pricing_configs ADD COLUMN IF NOT EXISTS pickup_payout_per_kg_inr FLOAT NOT NULL DEFAULT 10.0;
            ALTER TABLE pricing_configs ADD COLUMN IF NOT EXISTS pickup_payout_pct FLOAT NOT NULL DEFAULT 2.0;
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("pricing_configs")]
        with op.batch_alter_table("pricing_configs") as batch_op:
            for col in ["pickup_payout_pct", "pickup_payout_per_kg_inr", "pickup_payout_min_inr"]:
                if col in columns:
                    batch_op.drop_column(col)
        op.drop_table("partner_rate_slabs", if_exists=True)
        op.drop_table("partner_zones", if_exists=True)
        op.drop_table("delivery_partners", if_exists=True)
    else:
        op.execute(
            """
            ALTER TABLE pricing_configs DROP COLUMN IF EXISTS pickup_payout_min_inr;
            ALTER TABLE pricing_configs DROP COLUMN IF EXISTS pickup_payout_per_kg_inr;
            ALTER TABLE pricing_configs DROP COLUMN IF EXISTS pickup_payout_pct;
            DROP TABLE IF EXISTS partner_rate_slabs;
            DROP TABLE IF EXISTS partner_zones;
            DROP TABLE IF EXISTS delivery_partners;
            """
        )

