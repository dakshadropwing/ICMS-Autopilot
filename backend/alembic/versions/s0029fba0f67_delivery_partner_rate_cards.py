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
