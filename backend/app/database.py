import logging
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

logger = logging.getLogger("icms.database")

connect_args = {}
db_url = settings.DATABASE_URL
if db_url.startswith("sqlite"):
    connect_args["check_same_thread"] = False

try:
    engine = create_engine(
        db_url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )
    with engine.connect() as conn:
        pass
except Exception as e:
    logger.warning(f"Could not connect to primary DATABASE_URL ({e}). Using local SQLite database.")
    db_url = "sqlite:///./icms.db"
    connect_args = {"check_same_thread": False}
    engine = create_engine(
        db_url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Ensure local tables and columns exist
if db_url.startswith("sqlite"):
    try:
        from app.models import (
            User, Shipment, TrackingEvent, Address, KYCDocument, ShipmentDocument,
            SupportTicket, SupportTicketReply, PricingConfig, CountryRateOverride, Coupon, Notification
        )  # noqa: F401
        Base.metadata.create_all(bind=engine)
        import sqlite3
        raw_db_path = db_url.replace("sqlite:///", "").split("?")[0]
        if raw_db_path.startswith("./"):
            raw_db_path = raw_db_path[2:]
        try:
            conn = sqlite3.connect(raw_db_path)
            cursor = conn.cursor()
            for table_name, table in Base.metadata.tables.items():
                cursor.execute(f"PRAGMA table_info({table_name})")
                existing_cols = {row[1] for row in cursor.fetchall()}
                if not existing_cols:
                    continue
                for col in table.columns:
                    if col.name not in existing_cols:
                        col_type = col.type.compile(engine.dialect)
                        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type}")
            conn.commit()
            conn.close()
        except Exception:
            pass
    except Exception:
        pass



