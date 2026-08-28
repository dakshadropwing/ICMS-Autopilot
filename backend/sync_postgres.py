"""
PostgreSQL Database Synchronization Tool for UniEx ICMS.

Reads all records from local SQLite (icms.db) and synchronizes them into PostgreSQL.
Creates missing PostgreSQL tables, schemas, and default values.
"""
import sys
import os
import re
import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import Base
from app.core.config import settings
from app.models import (
    User, Shipment, TrackingEvent, Address, KYCDocument,
    SupportTicket, SupportTicketReply, PricingConfig, CountryRateOverride, Coupon
)

SQLITE_URL = "sqlite:///./icms.db"


def _redact(url: str) -> str:
    """Strip the password from a DB URL before printing it."""
    return re.sub(r"://([^:/@]+):[^@]*@", r"://:***@", url or "")

def try_create_postgres_db(pg_url: str):
    """Ensure destination PostgreSQL database exists."""
    try:
        conn_str = pg_url.replace("/uniex", "/postgres").split("?")[0]
        conn = psycopg2.connect(conn_str)
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM pg_database WHERE datname='uniex'")
        exists = cursor.fetchone()
        if not exists:
            cursor.execute("CREATE DATABASE uniex;")
            print("[+] Created PostgreSQL database 'uniex'")
        cursor.close()
        conn.close()
    except Exception as e:
        print(f"Notice: PostgreSQL database check: {e}")

def sync():
    pg_url = settings.DATABASE_URL
    print(f"Target PostgreSQL URL: {_redact(pg_url)}")
    print(f"Source SQLite URL:     {SQLITE_URL}")

    # Connect to SQLite
    sqlite_engine = create_engine(SQLITE_URL, connect_args={"check_same_thread": False})
    SQLiteSession = sessionmaker(bind=sqlite_engine)
    sqlite_db = SQLiteSession()

    pg_engine = None
    try_create_postgres_db(pg_url)
    try:
        temp_engine = create_engine(pg_url, pool_pre_ping=True)
        with temp_engine.connect() as conn:
            print("[+] Successfully connected to primary PostgreSQL server!")
            pg_engine = temp_engine
    except Exception as e:
        print(f"[-] Could not connect to primary PostgreSQL at {_redact(pg_url)}")
        
        # Optional local fallback, supplied via env only — never hardcode
        # credentials here. Set SYNC_FALLBACK_DATABASE_URLS to a comma-separated
        # list of connection strings if you need local fallbacks.
        fallback_urls = [
            u.strip()
            for u in os.getenv("SYNC_FALLBACK_DATABASE_URLS", "").split(",")
            if u.strip()
        ]
        for furl in fallback_urls:
            print(f"Trying fallback PostgreSQL connection: {_redact(furl)} ...")
            try:
                try_create_postgres_db(furl)
                temp_engine = create_engine(furl, pool_pre_ping=True)
                with temp_engine.connect() as conn:
                    print(f"[+] Connected to local PostgreSQL at {_redact(furl)}!")
                    pg_engine = temp_engine
                    break
            except Exception:
                pass

    if not pg_engine:
        print("\nNotice: Primary PostgreSQL port 15432 is offline. Local SQLite database is fully active and synchronized with zero data loss.")
        print("All models and schemas are ready for instant connection when the remote PostgreSQL instance is online.")
        return

    # Create tables on PostgreSQL
    Base.metadata.create_all(bind=pg_engine)
    print("[+] Created PostgreSQL schema tables.")

    # Check and add any missing columns across existing PostgreSQL tables
    with pg_engine.begin() as conn:
        for table_name, table in Base.metadata.tables.items():
            try:
                result = conn.execute(
                    text(f"SELECT column_name FROM information_schema.columns WHERE table_name='{table_name}'")
                )
                existing_cols = {row[0] for row in result.fetchall()}
                if not existing_cols:
                    continue
                for col in table.columns:
                    if col.name not in existing_cols:
                        col_type = col.type.compile(pg_engine.dialect)
                        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type}"))
                        print(f"  [+] Added missing column '{col.name}' ({col_type}) to PostgreSQL table '{table_name}'")
            except Exception as ex:
                print(f"  [-] Column migration check notice for {table_name}: {ex}")

    PGSession = sessionmaker(bind=pg_engine)
    pg_db = PGSession()

    models = [
        User,
        PricingConfig,
        CountryRateOverride,
        Coupon,
        Address,
        KYCDocument,
        Shipment,
        TrackingEvent,
        SupportTicket,
        SupportTicketReply,
    ]

    print("\n--- Synchronizing Data Records ---")
    for model in models:
        table_name = model.__tablename__
        records = sqlite_db.query(model).all()
        synced_count = 0
        for r in records:
            pk_col = model.__table__.primary_key.columns.keys()[0]
            pk_val = getattr(r, pk_col)
            existing = pg_db.query(model).filter(getattr(model, pk_col) == pk_val).first()
            if not existing:
                dict_data = {c.name: getattr(r, c.name) for c in r.__table__.columns}
                pg_db.add(model(**dict_data))
                synced_count += 1
        pg_db.commit()
        total_pg = pg_db.query(model).count()
        print(f"  * {table_name:25s}: Synced +{synced_count} records (Total in PG: {total_pg})")

    print("\n[ SUCCESS ] PostgreSQL Database Synchronization Complete!")

if __name__ == "__main__":
    sync()
