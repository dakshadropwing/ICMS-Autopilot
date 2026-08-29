import sqlite3
from app.database import engine, Base
import app.models  # load all models

def sync():
    # 1. Create any missing tables
    Base.metadata.create_all(bind=engine)
    print("Tables created / ensured via Base.metadata.create_all()")

    # 2. Check and add missing columns for each table in SQLite
    db_file = "icms.db"
    conn = sqlite3.connect(db_file)
    cursor = conn.cursor()

    for table_name, table in Base.metadata.tables.items():
        # Get existing columns
        cursor.execute(f"PRAGMA table_info({table_name})")
        existing_cols = {row[1] for row in cursor.fetchall()}
        
        if not existing_cols:
            continue

        for col in table.columns:
            if col.name not in existing_cols:
                col_type = col.type.compile(engine.dialect)
                print(f"Adding missing column: {table_name}.{col.name} ({col_type})")
                try:
                    cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type}")
                except Exception as e:
                    print(f"Error adding {col.name} to {table_name}: {e}")

    conn.commit()
    conn.close()
    print("SQLite sync complete!")

if __name__ == "__main__":
    sync()
