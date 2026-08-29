"""
PostgreSQL Database Synchronization Tool for UniEx ICMS.

Reads all records from local SQLite (icms.db) and synchronizes them into PostgreSQL via Cloudflare access tunnel or direct connection.
Creates missing PostgreSQL tables, schemas, default values, and resets sequence IDs.
"""
import sys
import os
import re
import psycopg2
from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import Base
from app.core.config import settings
import app.models  # Load all models into Base.metadata

SQLITE_URL = "sqlite:///./icms.db"


def _redact(url: str) -> str:
    """Strip the password from a DB URL before printing it."""
    return re.sub(r"://([^:/@]+):[^@]*@", r":// :***@", url or "")


def sync():
    pg_url = settings.DATABASE_URL
    print("============================================================")
    print("UNIEX ICMS — POSTGRESQL SYNCHRONIZATION")
    print("============================================================")
    print(f"Target PostgreSQL URL: {_redact(pg_url)}")
    print(f"Source SQLite URL:     {SQLITE_URL}")

    # Connect to SQLite
    sqlite_engine = create_engine(SQLITE_URL, connect_args={"check_same_thread": False})
    sqlite_conn = sqlite_engine.connect()

    try:
        pg_engine = create_engine(pg_url, pool_pre_ping=True)
        with pg_engine.connect() as conn:
            print("[+] Successfully connected to PostgreSQL server!")
    except Exception as e:
        print(f"[-] Connection failed to PostgreSQL at {_redact(pg_url)}: {e}")
        return

    # Ensure PostgreSQL schema tables exist
    Base.metadata.create_all(bind=pg_engine)
    print("[+] Verified and created all PostgreSQL tables.")

    # Check and add missing columns dynamically across existing PostgreSQL tables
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
                        print(f"  [+] Added missing column '{col.name}' ({col_type}) to table '{table_name}'")
            except Exception as ex:
                pass

    print("\n--- Synchronizing Data Records ---")
    
    # Sync each table using low-level SQL inserts for maximum speed and zero ORM autoflush issues
    pg_inspector = inspect(pg_engine)
    sqlite_inspector = inspect(sqlite_engine)
    
    for table in Base.metadata.sorted_tables:
        table_name = table.name
        if not pg_inspector.has_table(table_name):
            continue

        if not sqlite_inspector.has_table(table_name):
            with pg_engine.connect() as pg_conn:
                try:
                    res_total = pg_conn.execute(text(f"SELECT COUNT(*) FROM {table_name}"))
                    total_count = res_total.scalar()
                except Exception:
                    total_count = "N/A"
            print(f"  * {table_name:30s}: (PG only table, Total in PG: {total_count})")
            continue

        # Get existing PK values from PG
        pk_cols = [c.name for c in table.primary_key.columns]
        if not pk_cols:
            continue
        
        pk_col_name = pk_cols[0]

        with pg_engine.connect() as pg_conn:
            res = pg_conn.execute(text(f"SELECT {pk_col_name} FROM {table_name}"))
            existing_pks = {row[0] for row in res.fetchall()}

            # Fetch records from SQLite
            sqlite_res = sqlite_conn.execute(text(f"SELECT * FROM {table_name}"))
            sqlite_columns = sqlite_res.keys()
            sqlite_rows = sqlite_res.fetchall()

            new_rows = []
            for row in sqlite_rows:
                row_dict = dict(zip(sqlite_columns, row))
                if row_dict.get(pk_col_name) not in existing_pks:
                    new_rows.append(row_dict)

            if new_rows:
                # Filter out keys not in target PG table schema
                pg_table_cols = {c.name for c in table.columns}
                valid_rows = [
                    {k: v for k, v in r.items() if k in pg_table_cols}
                    for r in new_rows
                ]
                
                # Execute batch insert
                pg_conn.execute(table.insert(), valid_rows)
                pg_conn.commit()

            # Reset serial sequence for auto-increment PKs in PostgreSQL
            try:
                pg_conn.execute(text(
                    f"SELECT setval(pg_get_serial_sequence('{table_name}', '{pk_col_name}'), "
                    f"COALESCE((SELECT max({pk_col_name}) FROM {table_name}), 1))"
                ))
                pg_conn.commit()
            except Exception:
                pg_conn.rollback()

            try:
                res_total = pg_conn.execute(text(f"SELECT COUNT(*) FROM {table_name}"))
                total_count = res_total.scalar()
                pg_conn.commit()
            except Exception:
                pg_conn.rollback()
                total_count = "N/A"

            print(f"  * {table_name:30s}: +{len(new_rows):2d} new records (Total in PG: {total_count})")

    sqlite_conn.close()
    print("\n============================================================")
    print("[ SUCCESS ] POSTGRESQL DATABASE SYNCHRONIZATION COMPLETE")
    print("============================================================")


if __name__ == "__main__":
    sync()
